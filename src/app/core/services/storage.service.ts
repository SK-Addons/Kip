import { cloneDeep } from 'lodash-es';
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Subject } from 'rxjs';
import { IConfig } from "../interfaces/app-settings.interfaces";
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { ApplicationDataApiClientService, IJsonPatchOperation, TApplicationDataScope } from './application-data-api-client.service';
import { CONFIG_FILE_VERSION, SHARED_CONFIG_NAME } from '../config/config-file';

export interface Config {
  name: string,
  scope: string
}

/** A part of the active configuration that `patchConfig` replaces. */
export type TConfigPart = 'IAppConfig' | 'IThemeConfig' | 'Dashboards' | 'Array<IUnitDefaults>' | 'Array<IDatasetDef>' | 'INotificationConfig';

/** Where each part of the active configuration sits, under its name. The theme saves only its name. */
const PART_PATHS: Record<Exclude<TConfigPart, 'IThemeConfig'>, string> = {
  IAppConfig: 'app',
  Dashboards: 'dashboards',
  'Array<IUnitDefaults>': 'app/unitDefaults',
  'Array<IDatasetDef>': 'app/dataSets',
  INotificationConfig: 'app/notificationConfig'
};

/**
 * KIP's configuration files on the server (applicationData), through `ApplicationDataApiClientService`:
 * the active configuration's startup context and part updates, and the named configurations of the
 * Configuration page. Every write goes through the client's single queue.
 */
@Injectable({
  providedIn: 'root'
})
export class StorageService {
  private readonly client = inject(ApplicationDataApiClientService);

  /** Signal K serves applicationData on every server KIP supports. */
  public readonly isAppDataSupported = true;
  /** Name of the active configuration in the file. */
  public readonly sharedConfigName = SHARED_CONFIG_NAME;
  public storageServiceReady$ = new BehaviorSubject<boolean>(this.client.ready());
  /** The server refused a change to the active configuration (401 or 403): signed out, or rights lowered. */
  public readonly writeRefused$ = new Subject<void>();

  constructor() {
    toObservable(this.client.ready)
      .pipe(takeUntilDestroyed())
      .subscribe(ready => this.storageServiceReady$.next(ready));
  }

  /**
   * Waits until the user's configuration files can be read and written.
   *
   * @param {number} timeoutMs Maximum time to wait in milliseconds.
   * @returns {Promise<boolean>} Resolves true when ready; false on timeout.
   * @example if (!await this.storage.waitUntilReady()) { console.warn('Storage did not become ready in time.'); }
   */
  public waitUntilReady(timeoutMs = 10000): Promise<boolean> {
    return this.client.waitUntilReady(timeoutMs);
  }

  private ensureReady(): void {
    if (!this.client.ready()) {
      throw new Error('[StorageService] Not ready: storageServiceReady is false');
    }
  }

  /**
   * Lists the configurations saved on the server, in both Global and User scopes.
   *
   * @param {number} [forceConfigFileVersion] Reads another configuration file than the current one.
   * @return {Promise<Config[]>} The configurations, by scope and name.
   * @example const configs = await storage.listConfigs();
   */
  public async listConfigs(forceConfigFileVersion?: number): Promise<Config[]> {
    this.ensureReady();
    const version = this.versionOr(forceConfigFileVersion);
    const scopes = ['global', 'user'] as const;
    const lists = await Promise.all(scopes.map(scope => this.client.listKeys(scope, version)));
    return scopes.flatMap((scope, index) => throwIfFailed(lists[index]).map(name => ({ scope, name })));
  }

  /**
   * Reads a configuration saved on the server.
   *
   * @param {string} scope String value of either 'global' or 'user'
   * @param {string} configName String value of the config name
   * @param {number} [forceConfigFileVersion] Reads another configuration file than the current one.
   * @return {Promise<IConfig>} A copy of the configuration. Throws an `HttpErrorResponse` when it cannot be read.
   * @example const config = await storage.getConfig('user', 'default');
   */
  public async getConfig(scope: string, configName: string, forceConfigFileVersion?: number): Promise<IConfig> {
    this.ensureReady();
    const config = throwIfFailed(await this.client.read<IConfig>(toScope(scope), this.versionOr(forceConfigFileVersion), configName));
    return cloneDeep(config);
  }

  /**
   * Saves a whole configuration on the server under a name, replacing one of the same name. It waits its
   * turn behind the writes already queued, so none of them lands after it.
   *
   * @param {string} scope String value of either 'global' or 'user'
   * @param {string} configName String value of the config name
   * @param {IConfig} config config data to be saved
   * @param {number | string} [forceConfigFileVersion] Writes another configuration file than the current one.
   * @return {Promise<null>} Null once saved. Throws an `HttpErrorResponse` when the server refuses it.
   * @example await storage.setConfig('user', 'default', config);
   */
  public async setConfig(scope: string, configName: string, config: IConfig, forceConfigFileVersion?: number | string): Promise<null> {
    this.ensureReady();
    throwIfFailed(await this.client.write(toScope(scope), this.versionOr(forceConfigFileVersion), configName, config));
    console.log(`[Storage Service] Saved config [${configName}] to [${scope}] scope`);
    return null;
  }

  /**
   * Replaces a part of the active configuration on the server. A refusal (signed out, or rights lowered)
   * is reported on `writeRefused$`.
   *
   * @param {TConfigPart} part The part to replace.
   * @param {unknown} value Its new content.
   * @param {number} [forceConfigFileVersion] Writes another configuration file than the current one.
   * @example storage.patchConfig('Dashboards', dashboards);
   */
  public patchConfig(part: TConfigPart, value: unknown, forceConfigFileVersion?: number): void {
    this.ensureReady();
    void this.client.patch('user', this.versionOr(forceConfigFileVersion), [this.partOperation(part, value)]).then(result => {
      if (!result.ok && (result.error.reason === 'unauthorized' || result.error.reason === 'forbidden')) this.writeRefused$.next();
    });
  }

  /**
   * Deletes a configuration saved on the server.
   *
   * @param {string} scope destination storage scope of either global or user value
   * @param {string} name configuration name to delete
   * @param {number} [forceConfigFileVersion] Writes another configuration file than the current one.
   * @returns Resolves once the server has deleted it; rejects with an `HttpErrorResponse` when it refuses.
   * @example await storage.removeItem('user', 'race-config');
   */
  public async removeItem(scope: string, name: string, forceConfigFileVersion?: number): Promise<void> {
    this.ensureReady();
    throwIfFailed(await this.client.patch(toScope(scope), this.versionOr(forceConfigFileVersion), [{ op: 'remove', path: `/${name}` }]));
  }

  private versionOr(forced?: number | string): number | string {
    return forced ?? CONFIG_FILE_VERSION;
  }

  private partOperation(part: TConfigPart, value: unknown): IJsonPatchOperation {
    if (part === 'IThemeConfig') {
      return { op: 'replace', path: `/${this.sharedConfigName}/theme/themeName`, value: (value as { themeName?: unknown }).themeName };
    }
    return { op: 'replace', path: `/${this.sharedConfigName}/${PART_PATHS[part]}`, value };
  }
}

function toScope(scope: string): TApplicationDataScope {
  return scope === 'global' ? 'global' : 'user';
}

/** Gives the data, or throws the failure as an `HttpErrorResponse`, as this service's callers expect. */
function throwIfFailed<T>(result: ISkHttpResult<T>): T {
  if (result.ok) return result.data;
  const { error } = result;
  throw new HttpErrorResponse({ status: error.statusCode ?? 0, statusText: error.message, error: error.message });
}

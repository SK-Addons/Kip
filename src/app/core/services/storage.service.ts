import { cloneDeep } from 'lodash-es';
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Subject } from 'rxjs';
import { IConfig } from "../interfaces/app-settings.interfaces";
import type { ISkHttpFailure, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { ApplicationDataApiClientService, IJsonPatchOperation, TApplicationDataScope } from './application-data-api-client.service';

/** Name of the Global configuration the admin manages as everyone's starting configuration. */
export const DEFAULT_CONFIG_TEMPLATE_NAME = 'defaultConfigTemplate';

export interface Config {
  name: string,
  scope: string
}

export interface IStorageRemoteBootstrapContext {
  sharedConfigName: string;
  configFileVersion: number;
  initConfig: IConfig;
}

/** A part of the active configuration that `patchConfig` replaces. */
export type TConfigPart = 'IAppConfig' | 'IThemeConfig' | 'Dashboards' | 'Array<IUnitDefaults>' | 'Array<IDatasetDef>' | 'INotificationConfig';

/** Longest wait for the default configuration template: startup must not hang on it. */
const TEMPLATE_TIMEOUT_MS = 5000;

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
  private configFileVersion: number | null = null;
  public sharedConfigName = '';
  private InitConfig: IConfig | null = null;
  private _isRemoteContextBootstrapped = false;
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
    const configs: Config[] = [];
    for (const scope of ['global', 'user'] as const) {
      const names = throwIfFailed(await this.client.listKeys(scope, version));
      configs.push(...names.map(name => ({ scope, name })));
    }
    return configs;
  }

  /**
   * Reads the default configuration template: the Global configuration the admin manages as the starting
   * configuration of whoever has none (`session-scenarios.md`, D2). Works with or without a signed-in
   * user, wherever the server lets this principal read Global.
   *
   * @param fileVersion Configuration file to read (13 is `13.0.0.json`).
   * @param configVersion The configuration version KIP runs; an older template is ignored.
   * @returns The template, or null when there is none, it is older or incomplete, or it cannot be read in time.
   * @example const template = await storage.getDefaultConfigTemplate(CONFIG_FILE_VERSION, LATEST_CONFIG_VERSION);
   */
  public async getDefaultConfigTemplate(fileVersion: number, configVersion: number): Promise<IConfig | null> {
    if (!this.client.baseUrl()) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), TEMPLATE_TIMEOUT_MS); });
    const result = await Promise.race([this.client.read<IConfig>('global', fileVersion, DEFAULT_CONFIG_TEMPLATE_NAME), tooLate]);
    clearTimeout(timer);
    if (!result?.ok) return null;
    const template = result.data;
    const usable = template?.app?.configVersion === configVersion
      && Array.isArray(template.dashboards)
      && (template.theme === null || typeof template.theme === 'object');
    return usable ? template : null;
  }

  /**
   * Reads a configuration saved on the server.
   *
   * @param {string} scope String value of either 'global' or 'user'
   * @param {string} configName String value of the config name
   * @param {number} [forceConfigFileVersion] Reads another configuration file than the current one.
   * @param {boolean} isInitLoad Keeps the configuration as the startup one (`initConfig`).
   * @return {Promise<IConfig>} A copy of the configuration. Throws an `HttpErrorResponse` when it cannot be read.
   * @example const config = await storage.getConfig('user', 'default');
   */
  public async getConfig(scope: string, configName: string, forceConfigFileVersion?: number, isInitLoad?: boolean): Promise<IConfig> {
    this.ensureReady();
    const config = throwIfFailed(await this.client.read<IConfig>(toScope(scope), this.versionOr(forceConfigFileVersion), configName));
    if (isInitLoad) this.InitConfig = config;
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

  public set activeConfigFileVersion(v: number) {
    this.configFileVersion = v;
  }

  /**
   * Applies initializer-provided remote context into storage runtime state.
   * This method is the explicit handoff point used during bootstrap to avoid
   * startup races between services.
   *
   * @param {IStorageRemoteBootstrapContext} context Remote bootstrap context containing
   * shared config name, active file version, and the preloaded init configuration.
   * @returns {void} No return value.
   *
   * @example
   * this.storage.bootstrapRemoteContext({
   *   sharedConfigName: 'myBoat',
   *   configFileVersion: 13,
   *   initConfig: remoteConfig
   * });
   */
  public bootstrapRemoteContext(context: IStorageRemoteBootstrapContext): void {
    if (!context?.sharedConfigName || context.configFileVersion == null || !context.initConfig) {
      throw new Error('[StorageService] Invalid remote bootstrap context');
    }

    this.sharedConfigName = context.sharedConfigName;
    this.configFileVersion = context.configFileVersion;
    this.InitConfig = cloneDeep(context.initConfig);
    this._isRemoteContextBootstrapped = true;
    console.log(`[Storage Service] Bootstrap handoff applied (sharedConfig=${this.sharedConfigName}, fileVersion=${this.configFileVersion})`);
  }

  /**
   * Indicates whether remote startup context was explicitly bootstrapped.
   *
   * @returns {boolean} True when remote context was bootstrapped by initializer.
   *
   * @example
   * if (!this.storage.isRemoteContextBootstrapped()) {
   *   console.warn('Remote context missing.');
   * }
   */
  public isRemoteContextBootstrapped(): boolean {
    return this._isRemoteContextBootstrapped;
  }

  public get initConfig(): IConfig | null {
    return this.InitConfig;
  }

  private versionOr(forced?: number | string): number | string {
    return forced ?? this.configFileVersion ?? '';
  }

  private partOperation(part: TConfigPart, value: unknown): IJsonPatchOperation {
    const root = `/${this.sharedConfigName}`;
    switch (part) {
      case 'IAppConfig': return { op: 'replace', path: `${root}/app`, value };
      case 'IThemeConfig': return { op: 'replace', path: `${root}/theme/themeName`, value: (value as { themeName?: unknown }).themeName };
      case 'Dashboards': return { op: 'replace', path: `${root}/dashboards`, value };
      case 'Array<IUnitDefaults>': return { op: 'replace', path: `${root}/app/unitDefaults`, value };
      case 'Array<IDatasetDef>': return { op: 'replace', path: `${root}/app/dataSets`, value };
      case 'INotificationConfig': return { op: 'replace', path: `${root}/app/notificationConfig`, value };
    }
  }
}

function toScope(scope: string): TApplicationDataScope {
  return scope === 'global' ? 'global' : 'user';
}

/** Gives the data, or throws the failure as an `HttpErrorResponse`, as this service's callers expect. */
function throwIfFailed<T>(result: ISkHttpResult<T>): T {
  if (result.ok) return result.data;
  const { error } = result as ISkHttpFailure;
  throw new HttpErrorResponse({ status: error.statusCode ?? 0, statusText: error.message, error: error.message });
}

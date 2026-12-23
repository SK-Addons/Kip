import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ApplicationDataApiClientService, IJsonPatchOperation } from './application-data-api-client.service';
import type { Dashboard } from '../dashboard/dashboard.service';
import { CONFIG_FILE_VERSION, isKipConfiguration, SHARED_CONFIG_NAME, whyUnusable } from './config-file';
import { settingPath, TSettingKey } from './config-settings';

/** A change of one setting, for the configuration of `identity` (`AuthenticationService.identity`). */
export interface IConfigOperation {
  key: TSettingKey;
  value: unknown;
  identity: string;
}

/**
 * A change of the dashboards, for the configuration of `identity`: its JSON Patch (paths from the configuration's
 * root), and the list after it.
 */
export interface IDashboardsOperation {
  patch: IJsonPatchOperation[];
  dashboards: Dashboard[];
  identity: string;
}

/** Where the writer saves the configuration. */
export interface IConfigTarget {
  /**
   * Saves the operations, all or nothing.
   *
   * @param operations Changes of different settings.
   * @param dashboards Changes of the dashboards, in order.
   * @returns The outcome.
   */
  write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<ISkHttpResult<unknown>>;

  /**
   * Replaces the whole configuration.
   *
   * @param config The new configuration.
   * @param replaced What it takes the place of, to keep a copy of, saved with the new one or not at all.
   * @returns The outcome.
   */
  replace(config: IConfig, replaced?: unknown): Promise<ISkHttpResult<unknown>>;
}

const SAVED: ISkHttpResult<unknown> = { ok: true, statusCode: 200, data: null };
const NOT_ALLOWED: ISkHttpResult<unknown> = { ok: false, error: { reason: 'forbidden', message: 'Read-only access cannot replace the configuration' } };

/** The name a copy is kept under: no dot nor slash, which the server reads as a path. */
function copyName(): string {
  return `${SHARED_CONFIG_NAME}-copy-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}`;
}

/** The user's or device's configuration on the server (S1, S2): one JSON Patch request. */
export class ServerTarget implements IConfigTarget {
  constructor(private readonly client: ApplicationDataApiClientService) {}

  public write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<ISkHttpResult<unknown>> {
    const inConfig = (path: string): string => `/${SHARED_CONFIG_NAME}${path}`;
    // `add` sets an object member whether the file has it yet or not; JSON has no `undefined`.
    const settings = operations.map(({ key, value }): IJsonPatchOperation =>
      ({ op: 'add', path: inConfig(settingPath(key)), value: value ?? null }));
    const changes = dashboards.flatMap(({ patch }) => patch.map(operation =>
      ({ ...operation, path: inConfig(operation.path), ...(operation.from !== undefined && { from: inConfig(operation.from) }) })));
    return this.client.patch('user', CONFIG_FILE_VERSION, [...settings, ...changes]);
  }

  public replace(config: IConfig, replaced?: unknown): Promise<ISkHttpResult<unknown>> {
    if (replaced !== undefined) {
      return this.client.patch('user', CONFIG_FILE_VERSION, [
        { op: 'add', path: `/${copyName()}`, value: replaced },
        { op: 'add', path: `/${SHARED_CONFIG_NAME}`, value: config }
      ]);
    }
    return this.client.write('user', CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, config);
  }
}

/** Read-only access (S5): changes last until KIP reloads, nothing is saved. */
export class ReadOnlyTarget implements IConfigTarget {
  public write(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(SAVED);
  }

  public replace(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(NOT_ALLOWED);
  }
}

/** This browser (S4): the settings in `appConfig`, the theme in `themeConfig`, the dashboards in `dashboardsConfig`. */
export class BrowserTarget implements IConfigTarget {
  public write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<ISkHttpResult<unknown>> {
    return inBrowser(() => {
      const theme = operations.filter(({ key }) => key === 'themeName');
      const app = operations.filter(({ key }) => key !== 'themeName');
      if (app.length > 0) update('appConfig', app);
      if (theme.length > 0) update('themeConfig', theme);
      // Nothing else writes this browser's dashboards: the list after the last change is the whole change.
      const last = dashboards.at(-1);
      if (last) localStorage.setItem('dashboardsConfig', JSON.stringify(last.dashboards));
    });
  }

  public replace(config: IConfig, replaced?: unknown): Promise<ISkHttpResult<unknown>> {
    return inBrowser(() => {
      if (replaced !== undefined) localStorage.setItem(copyName(), JSON.stringify(replaced));
      const keys = ['dashboardsConfig', 'themeConfig', 'appConfig'];
      const before = keys.map(key => localStorage.getItem(key));
      const values = [config.dashboards ?? [], config.theme, config.app];
      try {
        keys.forEach((key, index) => localStorage.setItem(key, JSON.stringify(values[index])));
      } catch (error) {
        // All or nothing: dashboards of one version with the settings of another would be converted wrongly.
        keys.forEach(key => localStorage.removeItem(key));
        keys.forEach((key, index) => { if (before[index] !== null) localStorage.setItem(key, before[index]); });
        throw error;
      }
    });
  }
}

/** Writes this browser's storage: refused when the quota is exceeded, or storage is off in private mode. */
function inBrowser(write: () => void): Promise<ISkHttpResult<unknown>> {
  try {
    write();
    return Promise.resolve(SAVED);
  } catch (error) {
    return Promise.resolve({ ok: false, error: { reason: 'bad-response', message: String(error) } });
  }
}

/**
 * Reads the configuration kept in this browser.
 *
 * @returns It, or null when this browser has none (no settings yet).
 * @example const mine = readBrowserConfig();
 */
export function readBrowserConfig(): IConfig | null {
  const app = readStoredJson('appConfig') as IConfig['app'];
  if (!app) return null;
  const dashboards = readStoredJson('dashboardsConfig');
  return { app, theme: readStoredJson('themeConfig') as IConfig['theme'], dashboards: Array.isArray(dashboards) ? dashboards : [] };
}

/**
 * The configuration kept in this browser, when it has dashboards: from a time KIP ran without a user or device
 * signed in. A first sign-in offers to keep it.
 *
 * @returns It, or null when there is none worth keeping, or none KIP can use.
 * @example if (keptBrowserConfig()) { offerToKeepIt(); }
 */
export function keptBrowserConfig(): IConfig | null {
  const kept = readBrowserConfig();
  return kept && kept.dashboards.length > 0 && isKipConfiguration(kept) && !whyUnusable(kept) ? kept : null;
}

/**
 * Reads a JSON value kept in this browser.
 *
 * @param key The `localStorage` key.
 * @returns The value, or null when there is none or it cannot be read.
 * @example const app = readStoredJson('appConfig') as IAppConfig | null;
 */
export function readStoredJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function update(key: string, operations: readonly IConfigOperation[]): void {
  const stored = readStoredJson(key);
  const object: Record<string, unknown> = stored && typeof stored === 'object' ? stored as Record<string, unknown> : {};
  for (const { key: setting, value } of operations) object[setting] = value;
  localStorage.setItem(key, JSON.stringify(object));
}

import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { CONFIG_FILE_VERSION, SHARED_CONFIG_NAME } from './config-file';
import { settingPath, TSettingKey } from './config-settings';

/** A change of one setting, for the configuration of `identity` (`AuthenticationService.identity`). */
export interface IConfigOperation {
  key: TSettingKey;
  value: unknown;
  identity: string;
}

/** Where the writer saves the configuration. */
export interface IConfigTarget {
  /**
   * Saves the operations, all or nothing.
   *
   * @param operations Changes of different settings.
   * @returns The outcome.
   */
  write(operations: readonly IConfigOperation[]): Promise<ISkHttpResult<unknown>>;
}

const SAVED: ISkHttpResult<unknown> = { ok: true, statusCode: 200, data: null };

/** The user's or device's configuration on the server (S1, S2): one JSON Patch request. */
export class ServerTarget implements IConfigTarget {
  constructor(private readonly client: ApplicationDataApiClientService) {}

  public write(operations: readonly IConfigOperation[]): Promise<ISkHttpResult<unknown>> {
    // `add` sets an object member whether the file has it yet or not; JSON has no `undefined`.
    return this.client.patch('user', CONFIG_FILE_VERSION, operations.map(({ key, value }) =>
      ({ op: 'add', path: `/${SHARED_CONFIG_NAME}${settingPath(key)}`, value: value ?? null })));
  }
}

/** Read-only access (S5): changes last until KIP reloads, nothing is saved. */
export class ReadOnlyTarget implements IConfigTarget {
  public write(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(SAVED);
  }
}

/** This browser (S4): the settings in `appConfig`, the theme in `themeConfig`. */
export class BrowserTarget implements IConfigTarget {
  public write(operations: readonly IConfigOperation[]): Promise<ISkHttpResult<unknown>> {
    const theme = operations.filter(({ key }) => key === 'themeName');
    const app = operations.filter(({ key }) => key !== 'themeName');
    if (app.length > 0) update('appConfig', app);
    if (theme.length > 0) update('themeConfig', theme);
    return Promise.resolve(SAVED);
  }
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

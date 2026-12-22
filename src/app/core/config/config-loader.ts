import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpError } from '../interfaces/signalk-http.interfaces';
import type { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { defaultConfig } from '../../../default-config/config.blank.const';
import { CONFIG_FILE_VERSION, isAutoUpgradable, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME } from './config-file';
import { BrowserTarget, readStoredJson } from './config-targets';

/** Name of the Global configuration the admin manages as everyone's starting configuration. */
export const DEFAULT_CONFIG_TEMPLATE_NAME = 'defaultConfigTemplate';
/** Longest wait for the default configuration template: startup must not hang on it. */
const TEMPLATE_TIMEOUT_MS = 5000;
/** The file of KIP versions before 3, read only to offer the upgrade of its configuration. */
const LEGACY_FILE_VERSION = 9;

/**
 * What loading the configuration found:
 * - `loaded`: a configuration, maybe of an older version (then it waits for its upgrade);
 * - `missing`: none yet on the server, a first start (`legacyUpgradeAvailable`: an older KIP's one can be upgraded);
 * - `error`: it could not be read (`status`: the HTTP status, 0 without an answer).
 */
export type TConfigLoad =
  | { kind: 'loaded'; document: IConfig }
  | { kind: 'missing'; legacyUpgradeAvailable: boolean }
  | { kind: 'error'; status: number | undefined };

type TClient = Pick<ApplicationDataApiClientService, 'read' | 'waitUntilReady'>;

/** A read that failed: its HTTP status, 0 when the server did not answer. */
function failed(error: ISkHttpError): TConfigLoad {
  return { kind: 'error', status: error.statusCode ?? 0 };
}

/**
 * Reads the default configuration template (`session-scenarios.md`, D2), wherever the session may read Global.
 *
 * @param client The applicationData client.
 * @returns The template, or null when there is none, it is older or incomplete, or it cannot be read in time.
 * @example const template = await readTemplate(client);
 */
export async function readTemplate(client: TClient): Promise<IConfig | null> {
  const result = await client.read<IConfig>('global', CONFIG_FILE_VERSION, DEFAULT_CONFIG_TEMPLATE_NAME, TEMPLATE_TIMEOUT_MS);
  if (!result.ok) return null;
  const template = result.data;
  const usable = template?.app?.configVersion === LATEST_CONFIG_VERSION
    && Array.isArray(template.dashboards)
    && (template.theme === null || typeof template.theme === 'object');
  return usable ? template : null;
}

/**
 * The configuration a user, device or browser starts from: the admin's template, else KIP's blank configuration.
 *
 * @param client The applicationData client.
 * @returns A configuration of its own (a copy).
 * @example await config.replaceDocument(await startingConfig(client));
 */
export async function startingConfig(client: TClient): Promise<IConfig> {
  return await readTemplate(client) ?? structuredClone(defaultConfig);
}

/**
 * The configuration of a user or device who may save (C2, C6). On the first start after an update from KIP 3
 * or 4 it is only in the previous file: KIP then starts with that one, and upgrades it.
 *
 * @param client The applicationData client.
 * @returns What was found.
 */
export async function loadFromServer(client: TClient): Promise<TConfigLoad> {
  if (!await client.waitUntilReady()) return { kind: 'error', status: undefined };
  const current = await client.read<IConfig>('user', CONFIG_FILE_VERSION, SHARED_CONFIG_NAME);
  if (current.ok) return { kind: 'loaded', document: current.data };
  if (current.error.statusCode !== 404) return failed(current.error);

  const previous = await client.read<IConfig>('user', PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME);
  if (previous.ok && isAutoUpgradable(previous.data?.app?.configVersion)) return { kind: 'loaded', document: previous.data };
  // Only a missing file means a first start: an older configuration that cannot be read now must not be lost.
  if (!previous.ok && previous.error.statusCode !== 404) return failed(previous.error);
  const legacy = await client.read<IConfig>('user', LEGACY_FILE_VERSION, SHARED_CONFIG_NAME);
  return { kind: 'missing', legacyUpgradeAvailable: legacy.ok && legacy.data?.app?.configVersion === 10 };
}

/**
 * The configuration of a read-only account or device (C3, C7, D1, D8): its own, when an admin placed one on
 * the server, else the template, else the blank configuration. It cannot save, so no first start and no upgrade.
 *
 * @param client The applicationData client.
 * @returns What was found.
 */
export async function loadReadOnly(client: TClient): Promise<TConfigLoad> {
  if (!await client.waitUntilReady()) return { kind: 'error', status: undefined };
  const own = await client.read<IConfig>('user', CONFIG_FILE_VERSION, SHARED_CONFIG_NAME);
  if (own.ok) return { kind: 'loaded', document: own.data };
  if (own.error.statusCode !== 404) return failed(own.error);
  return { kind: 'loaded', document: await startingConfig(client) };
}

/**
 * This browser's configuration (C1, C4, C8). A browser without one starts from the template the first time,
 * when it may read it (C4); otherwise from the blank configuration. It is kept from then on.
 *
 * @param client The applicationData client.
 * @param fromTemplate True when the session may read the template (anonymous read).
 * @returns What was found.
 */
export async function loadFromBrowser(client: TClient, fromTemplate: boolean): Promise<TConfigLoad> {
  if (readStoredJson('appConfig') === null) {
    const start = (fromTemplate ? await readTemplate(client) : null) ?? structuredClone(defaultConfig);
    void new BrowserTarget().replace(start);
  }
  const dashboards = readStoredJson('dashboardsConfig');
  return {
    kind: 'loaded',
    document: {
      app: readStoredJson('appConfig') as IConfig['app'],
      theme: readStoredJson('themeConfig') as IConfig['theme'],
      dashboards: Array.isArray(dashboards) ? dashboards : []
    }
  };
}

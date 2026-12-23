import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpError } from '../interfaces/signalk-http.interfaces';
import type { ApplicationDataApiClientService } from './application-data-api-client.service';
import { defaultConfig } from '../../../default-config/config.blank.const';
import { CONFIG_FILE_VERSION, isAutoUpgradable, isKipConfiguration, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, TOO_OLD_REASON, whyUnusable } from './config-file';
import { BrowserTarget, readBrowserConfig } from './config-targets';
import { withStartingDashboard } from './config-dashboards';

/** Name of the Global configuration the admin manages as everyone's starting configuration. */
export const DEFAULT_CONFIG_TEMPLATE_NAME = 'defaultConfigTemplate';
/** Longest wait for the user's configuration: a server that takes the request and never answers must not hold KIP. */
const READ_TIMEOUT_MS = 30_000;
/** Longest wait for the default configuration template: startup must not hang on it. */
const TEMPLATE_TIMEOUT_MS = 5000;
/** The file of KIP 2, whose configuration KIP does not upgrade: read only to tell the user (R4). */
const LEGACY_FILE_VERSION = 9;

/**
 * What loading the configuration found:
 * - `loaded`: a configuration, maybe of an older version, which waits for its upgrade (`previousFile`: read from the
 *   file KIP 3 and 4 use, which keeps it);
 * - `missing`: none yet on the server, a first start;
 * - `unusable`: KIP cannot use what it read (`why`: the reason, for the user). Nothing was changed in it;
 *   `document` is what it read, to keep a copy of; undefined when it is in a file KIP never writes.
 * - `error`: it could not be read (`status`: the HTTP status, 0 without an answer).
 */
export type TConfigLoad =
  | { kind: 'loaded'; document: IConfig; previousFile?: true }
  | { kind: 'missing' }
  | { kind: 'unusable'; why: string; document: unknown }
  | { kind: 'error'; status: number | undefined };

/**
 * Tells a configuration KIP cannot use from the others.
 *
 * @param found What loading found.
 * @returns The same, or `unusable` with the reason.
 * @example const found = checked(await loadFromServer(client));
 */
export function checked(found: TConfigLoad): TConfigLoad {
  const why = found.kind === 'loaded' ? whyUnusable(found.document) : null;
  return found.kind === 'loaded' && why ? { kind: 'unusable', why, document: found.document } : found;
}

/** What reading the server's configuration takes from the applicationData client. */
export type TClient = Pick<ApplicationDataApiClientService, 'read' | 'waitUntilReady'>;

/** The user's or device's own configuration: `null` when it has none (404). */
async function readOwn(client: TClient): Promise<TConfigLoad | null> {
  if (!await client.waitUntilReady()) return { kind: 'error', status: undefined };
  const own = await client.read<IConfig>('user', CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, READ_TIMEOUT_MS);
  if (own.ok) return { kind: 'loaded', document: own.data };
  return own.error.statusCode === 404 ? null : failed(own.error);
}

/**
 * The user's or device's configuration in the file of KIP 3 and 4: `null` when there is none to upgrade. Only a missing
 * file means that: one that cannot be read now must not be taken for a first start.
 */
async function readPrevious(client: TClient): Promise<TConfigLoad | null> {
  const previous = await client.read<IConfig>('user', PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, READ_TIMEOUT_MS);
  if (previous.ok) return isAutoUpgradable(previous.data?.app?.configVersion) ? { kind: 'loaded', document: previous.data, previousFile: true } : null;
  return previous.error.statusCode === 404 ? null : failed(previous.error);
}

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
  return result.ok && isKipConfiguration(result.data, LATEST_CONFIG_VERSION) ? result.data : null;
}

/**
 * The configuration a user, device or browser starts from: the admin's template, else KIP's blank configuration.
 *
 * @param client The applicationData client.
 * @returns A configuration of its own (a copy).
 * @example await config.replaceDocument(await startingConfig(client));
 */
export async function startingConfig(client: TClient): Promise<IConfig> {
  const template = await readTemplate(client);
  return template ? withStartingDashboard(template) : blankConfig();
}

/**
 * KIP's blank configuration: the default settings and the blank dashboard.
 *
 * @returns A configuration of its own.
 * @example await config.replaceDocument(blankConfig());
 */
export function blankConfig(): IConfig {
  return withStartingDashboard(structuredClone(defaultConfig));
}

/**
 * The configuration of a user or device who may save (C2, C6). On the first start after an update from KIP 3
 * or 4 it is only in the previous file: KIP then starts with that one, to upgrade it. One of KIP 2 cannot be used.
 *
 * @param client The applicationData client.
 * @returns What was found.
 */
export async function loadFromServer(client: TClient): Promise<TConfigLoad> {
  const own = await readOwn(client);
  if (own) return own;

  const previous = await readPrevious(client);
  if (previous) return previous;
  const legacy = await client.read<IConfig>('user', LEGACY_FILE_VERSION, SHARED_CONFIG_NAME, READ_TIMEOUT_MS);
  return legacy.ok && legacy.data?.app?.configVersion === 10 ? { kind: 'unusable', why: TOO_OLD_REASON, document: undefined } : { kind: 'missing' };
}

/**
 * The configuration of a read-only account or device (C3, C7, D1, D8): its own, when an admin placed one on
 * the server, else the one an older KIP left (E9), else the template, else the blank configuration. It cannot save, so no
 * first start.
 *
 * @param client The applicationData client.
 * @returns What was found.
 */
export async function loadReadOnly(client: TClient): Promise<TConfigLoad> {
  return await readOwn(client) ?? await readPrevious(client) ?? { kind: 'loaded', document: await startingConfig(client) };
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
  const kept = readBrowserConfig();
  if (kept) return { kind: 'loaded', document: kept };
  // Without the template's dashboards, none is written: the blank one shows until the user changes it, and a
  // browser never used keeps no dashboards to offer at a first sign-in.
  const start = (fromTemplate ? await readTemplate(client) : null) ?? structuredClone(defaultConfig);
  await new BrowserTarget().replace(start);
  return { kind: 'loaded', document: start };
}

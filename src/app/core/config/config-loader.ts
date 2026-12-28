import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpError, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { defaultConfig } from '../../../default-config/config.blank.const';
import { isAutoUpgradable, isKipConfiguration, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, TOO_OLD_REASON, whyUnusable } from './config-file';
import { configOf, IEntryRef, INamedConfig } from './config-entries';
import { BrowserProfiles, IConfigReaders, READ_TIMEOUT_MS, readBrowserProfiles, readEarlierBrowserConfig, TReader } from './config-targets';
import { withStartingDashboard } from './config-dashboards';

/**
 * What the storage holds for a session, read and nothing written: the read side of the configuration engine.
 * `ConfigService` takes what is found and decides what follows (a first start, an upgrade, Start fresh).
 */

/** Longest wait for the default template: startup must not hang on it. */
const TEMPLATE_TIMEOUT_MS = 5000;
/** The file of KIP 2, whose configuration KIP does not upgrade: read only to tell the user (R4). */
const LEGACY_FILE_VERSION = 9;

/**
 * What loading the configuration found:
 * - `loaded`: a configuration, maybe of an older version, which waits for its upgrade (`previousFile`: read from the
 *   file KIP 3 and 4 use, which keeps it). `profile`: the profile it is, when it is one; none for the previous file, a
 *   read-only session's starting configuration, or what a browser kept before profiles (`earlier`), which is no
 *   profile yet;
 * - `missing`: none yet, a first start;
 * - `unusable`: KIP cannot use what it read (`why`: the reason, for the user). Nothing was changed in it. `profile`:
 *   the profile it is, which Start fresh replaces;
 * - `error`: it could not be read (`status`: the HTTP status, 0 without an answer).
 */
export type TConfigLoad =
  | { kind: 'loaded'; document: IConfig; profile?: IEntryRef; previousFile?: true; earlier?: true }
  | { kind: 'missing' }
  | { kind: 'unusable'; why: string; document: unknown; profile?: IEntryRef }
  | { kind: 'error'; status: number | undefined };

/**
 * Tells a configuration KIP cannot use from the others.
 *
 * @param found What loading found.
 * @returns The same, or `unusable` with the reason.
 * @example const found = checked(await loadFromServer(readers));
 */
export function checked(found: TConfigLoad): TConfigLoad {
  const why = found.kind === 'loaded' ? whyUnusable(found.document) : null;
  return found.kind === 'loaded' && why ? { kind: 'unusable', why, document: found.document, ...(found.profile && { profile: found.profile }) } : found;
}

/** A read that failed: its HTTP status, 0 when the server did not answer. */
function failed(error: ISkHttpError): TConfigLoad {
  return { kind: 'error', status: error.statusCode ?? 0 };
}

/** A profile read: its configuration, and which profile it is. What is no object stays as it is, for `checked`. */
function loadedProfile(id: string, entry: INamedConfig): TConfigLoad {
  const isObject = !!entry && typeof entry === 'object' && !Array.isArray(entry);
  return {
    kind: 'loaded',
    document: isObject ? configOf(entry) : entry as unknown as IConfig,
    profile: { id, name: isObject && typeof entry.name === 'string' ? entry.name : null }
  };
}

/**
 * The open profile of a user, a device or this browser: the one the file says is open, else its first one, when the
 * open one was deleted elsewhere (CF-G4). Null when there is no profile yet.
 *
 * @param profiles The session's profiles.
 * @returns What was found, or null.
 * @example const own = await loadOpenProfile(readers.profiles);
 */
export async function loadOpenProfile(profiles: IConfigReaders['profiles']): Promise<TConfigLoad | null> {
  const openId = await profiles.readOpenId();
  if (!openId.ok) return failed(openId.error);
  if (openId.data) {
    const entry = await profiles.read(openId.data);
    if (entry.ok) return loadedProfile(openId.data, entry.data);
    if (entry.error.statusCode !== 404) return failed(entry.error);
  }
  const listed = await profiles.list();
  if (!listed.ok) return failed(listed.error);
  const first = listed.data[0];
  if (!first) return null;
  const entry = await profiles.read(first.id);
  return entry.ok ? loadedProfile(first.id, entry.data) : failed(entry.error);
}

/**
 * The user's or device's configuration in the file of KIP 3 and 4: null when there is none to upgrade. Only a missing
 * file means that: one that cannot be read now must not be taken for a first start.
 */
async function loadPrevious(older: TReader): Promise<TConfigLoad | null> {
  const previous = await older.read<IConfig>('user', PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, READ_TIMEOUT_MS);
  if (previous.ok) return isAutoUpgradable(previous.data?.app?.configVersion) ? { kind: 'loaded', document: previous.data, previousFile: true } : null;
  return previous.error.statusCode === 404 ? null : failed(previous.error);
}

/**
 * Reads the default template (D2), wherever the session may read Global.
 *
 * @param templates Global's templates.
 * @returns The default template, or null when there is none, it is older or incomplete, or it cannot be read in time.
 * @example const template = await readDefaultTemplate(readers.templates);
 */
export async function readDefaultTemplate(templates: IConfigReaders['templates']): Promise<IConfig | null> {
  const result = await templates.readDefault(TEMPLATE_TIMEOUT_MS);
  return result.ok && isKipConfiguration(result.data, LATEST_CONFIG_VERSION) ? result.data : null;
}

/**
 * The configuration a user, device or browser starts from: the admin's template, else KIP's blank configuration.
 *
 * @param templates Global's templates.
 * @returns A configuration of its own (a copy).
 * @example await config.replaceDocument(await startingConfig(readers.templates));
 */
export async function startingConfig(templates: IConfigReaders['templates']): Promise<IConfig> {
  const template = await readDefaultTemplate(templates);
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
 * @param readers The session's storage.
 * @returns What was found.
 */
export async function loadFromServer(readers: IConfigReaders): Promise<TConfigLoad> {
  const own = await loadOpenProfile(readers.profiles);
  if (own) return own;
  const previous = await loadPrevious(readers.older);
  if (previous) return previous;
  const legacy = await readers.older.read<IConfig>('user', LEGACY_FILE_VERSION, SHARED_CONFIG_NAME, READ_TIMEOUT_MS);
  return legacy.ok && legacy.data?.app?.configVersion === 10 ? { kind: 'unusable', why: TOO_OLD_REASON, document: undefined } : { kind: 'missing' };
}

/**
 * The configuration of a read-only account or device (C3, C7, D1, D8): its own, when an admin placed one on
 * the server, else the one an older KIP left (E9), else the template, else the blank configuration. It cannot save, so no
 * first start.
 *
 * @param readers The session's storage.
 * @returns What was found.
 */
export async function loadReadOnly(readers: IConfigReaders): Promise<TConfigLoad> {
  return await loadOpenProfile(readers.profiles) ?? await loadPrevious(readers.older) ?? { kind: 'loaded', document: await startingConfig(readers.templates) };
}

/**
 * This browser's open profile (C1, C4, C8). A browser that kept its configuration before profiles gives it as
 * `earlier`, no profile yet; a browser without any is a first start. Nothing is written.
 *
 * @returns What was found.
 */
export function loadFromBrowser(): Promise<TConfigLoad> {
  if (readBrowserProfiles()) return loadOpenProfile(new BrowserProfiles()).then(found => found ?? { kind: 'missing' });
  const earlier = readEarlierBrowserConfig();
  return Promise.resolve(earlier ? { kind: 'loaded', document: earlier, earlier: true } : { kind: 'missing' });
}

/**
 * The configuration this browser keeps, when it has dashboards: from a time KIP ran without a user or device signed
 * in. A first sign-in offers to keep it (C2, C6).
 *
 * @returns It, or null when there is none worth keeping, or none KIP can use.
 * @example if (await keptBrowserConfig()) offerToKeepIt();
 */
export async function keptBrowserConfig(): Promise<IConfig | null> {
  const found = checked(await loadFromBrowser());
  return found.kind === 'loaded' && (found.document.dashboards?.length ?? 0) > 0 && isKipConfiguration(found.document) ? found.document : null;
}

/** A configuration in the file of KIP 3 and 4, by scope and name. */
export interface IPreviousConfig {
  scope: 'user' | 'global';
  name: string;
  config: IConfig;
}

/**
 * Every configuration in the file of KIP 3 and 4, for the upgrade (CF-U1): the user's or device's, and with
 * `withGlobal` Global's too. The file is only read: it stays as it was.
 *
 * @param older The files of older KIPs.
 * @param withGlobal Global's too, which only an admin's KIP upgrades.
 * @returns The configurations; failed when a list cannot be read.
 * @example const previous = await readPreviousConfigs(readers.older, true);
 */
export async function readPreviousConfigs(older: TReader, withGlobal: boolean): Promise<ISkHttpResult<IPreviousConfig[]>> {
  const scopes: IPreviousConfig['scope'][] = withGlobal ? ['user', 'global'] : ['user'];
  const found: IPreviousConfig[] = [];
  for (const scope of scopes) {
    const names = await older.listKeys(scope, PREVIOUS_CONFIG_FILE_VERSION, '', READ_TIMEOUT_MS);
    if (!names.ok && names.error.statusCode === 404) continue;
    if (!names.ok) return names;
    const configs = await Promise.all(names.data.map(name => older.read<IConfig>(scope, PREVIOUS_CONFIG_FILE_VERSION, name, READ_TIMEOUT_MS)));
    for (const [index, name] of names.data.entries()) {
      const config = configs[index];
      if (!config.ok) return config;
      found.push({ scope, name, config: config.data });
    }
  }
  return { ok: true, statusCode: 200, data: found };
}

import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ISkHttpError, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { isAutoUpgradable, isKipConfiguration, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME, TOO_OLD_REASON, whyUnusable } from './config-file';
import { configOf, IEntryRef, INamedConfig, INamedSource } from './config-entries';
import { IBrowserReaders, IConfigReaders, ITemplatesStorage, READ_TIMEOUT_MS, TReader } from './config-targets';
import { isPlainObject } from 'lodash-es';
import type { TApplicationDataScope } from './application-data-api-client.service';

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
  const isObject = isPlainObject(entry);
  return {
    kind: 'loaded',
    document: isObject ? configOf(entry) : entry as unknown as IConfig,
    profile: { id, name: isObject && typeof entry.name === 'string' ? entry.name : null }
  };
}

/**
 * Reads one profile, whichever the file says is open.
 *
 * @param profiles The session's profiles.
 * @param id The profile.
 * @returns What was found; an `error` with the status 404 when the profile is gone.
 * @example const found = await loadProfile(readers.profiles, 'p-1');
 */
export async function loadProfile(profiles: Pick<IConfigReaders['profiles'], 'read'>, id: string): Promise<TConfigLoad> {
  const entry = await profiles.read(id);
  return entry.ok ? loadedProfile(id, entry.data) : failed(entry.error);
}

/**
 * The open profile of a user, a device or this browser: the one the file says is open, else its first one, when the
 * open one was deleted elsewhere (CF-G4). Null when there is no profile yet.
 */
async function loadOpenProfile(profiles: IConfigReaders['profiles']): Promise<TConfigLoad | null> {
  const openId = await profiles.readOpenId();
  if (!openId.ok) return failed(openId.error);
  if (openId.data) {
    const open = await loadProfile(profiles, openId.data);
    if (open.kind !== 'error' || open.status !== 404) return open;
  }
  const listed = await profiles.list();
  if (!listed.ok) return failed(listed.error);
  const first = listed.data[0];
  return first ? loadProfile(profiles, first.id) : null;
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
 * @example const template = await readDefaultTemplate(writer.templates());
 */
export async function readDefaultTemplate(templates: Pick<ITemplatesStorage, 'readDefault'>): Promise<IConfig | null> {
  const result = await templates.readDefault(TEMPLATE_TIMEOUT_MS);
  return result.ok && isKipConfiguration(result.data, LATEST_CONFIG_VERSION) ? result.data : null;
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
 * the server, else the one an older KIP left (E9). `missing` when it has neither: it cannot save, so it starts from
 * the starting configuration for the visit.
 *
 * @param readers The session's storage.
 * @returns What was found.
 */
export async function loadReadOnly(readers: IConfigReaders): Promise<TConfigLoad> {
  return await loadOpenProfile(readers.profiles) ?? await loadPrevious(readers.older) ?? { kind: 'missing' };
}

/**
 * This browser's open profile (C1, C4, C8). A browser that kept its configuration before profiles gives it as
 * `earlier`, no profile yet; a browser without any is a first start. Nothing is written.
 *
 * @param browser This browser's storage.
 * @returns What was found.
 * @example const found = await loadFromBrowser(writer.browserReaders());
 */
export async function loadFromBrowser(browser: IBrowserReaders): Promise<TConfigLoad> {
  const own = await loadOpenProfile(browser.profiles);
  if (own) return own;
  const earlier = browser.earlier();
  return earlier ? { kind: 'loaded', document: earlier, earlier: true } : { kind: 'missing' };
}

/**
 * The configuration this browser keeps, when it has dashboards: from a time KIP ran without a user or device signed
 * in. A first sign-in offers to keep it (C2, C6).
 *
 * @param browser This browser's storage.
 * @returns It, or null when there is none worth keeping, or none KIP can use.
 * @example if (await keptBrowserConfig(writer.browserReaders())) offerToKeepIt();
 */
export async function keptBrowserConfig(browser: IBrowserReaders): Promise<IConfig | null> {
  const found = checked(await loadFromBrowser(browser));
  return found.kind === 'loaded' && (found.document.dashboards?.length ?? 0) > 0 && isKipConfiguration(found.document) ? found.document : null;
}

/**
 * The names of the configurations in the file of KIP 3 and 4, for the upgrade (CF-U1).
 *
 * @param older The files of older KIPs.
 * @param scope The user's or device's (`user`), or Global's.
 * @returns The names; none when there is no file.
 * @example const names = await readPreviousNames(readers.older, 'global');
 */
export async function readPreviousNames(older: TReader, scope: TApplicationDataScope): Promise<ISkHttpResult<string[]>> {
  const names = await older.listKeys(scope, PREVIOUS_CONFIG_FILE_VERSION, '', READ_TIMEOUT_MS);
  return !names.ok && names.error.statusCode === 404 ? { ok: true, statusCode: 200, data: [] } : names;
}

/**
 * Configurations in the file of KIP 3 and 4, for the upgrade (CF-U1). The file is only read: it stays as it was.
 *
 * @param older The files of older KIPs.
 * @param scope The user's or device's (`user`), or Global's.
 * @param only The names to read; all of them when left out.
 * @returns The configurations; failed when one cannot be read.
 * @example const previous = await readPreviousConfigs(readers.older, 'user');
 */
export async function readPreviousConfigs(older: TReader, scope: TApplicationDataScope, only?: readonly string[]): Promise<ISkHttpResult<INamedSource[]>> {
  const names = only ? { ok: true as const, statusCode: 200, data: [...only] } : await readPreviousNames(older, scope);
  if (!names.ok) return names;
  const configs = await Promise.all(names.data.map(name => older.read<IConfig>(scope, PREVIOUS_CONFIG_FILE_VERSION, name, READ_TIMEOUT_MS)));
  const found: INamedSource[] = [];
  for (const [index, name] of names.data.entries()) {
    const config = configs[index];
    if (!config.ok) return config;
    found.push({ name, config: config.data });
  }
  return { ok: true, statusCode: 200, data: found };
}

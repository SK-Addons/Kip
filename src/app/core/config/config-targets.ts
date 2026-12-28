import { isPlainObject, set } from 'lodash-es';
import type { ISkHttpError, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ApplicationDataApiClientService, IJsonPatchOperation, TApplicationDataScope } from './application-data-api-client.service';
import type { Dashboard } from '../dashboard/dashboard.service';
import { CONFIG_FILE_VERSION } from './config-file';
import {
  ACTIVE_PROFILE_KEY, BROWSER_PROFILE_PREFIX, BROWSER_PROFILES_KEY, DEFAULT_TEMPLATE_KEY, DEFAULT_TEMPLATE_SOURCE_KEY, entryPath, entryPointer, IEntryLocation,
  IEntryRef, INamedConfig, IProfilesFile, PROFILES_KEY, TCollection, TEMPLATES_KEY
} from './config-entries';
import { settingPath, TSettingKey } from './config-settings';

/**
 * Where the configurations are kept: reads and writes only. The storage knows no rule (which profile a session opens,
 * what a default template is for, what Start fresh means): `ConfigService` decides, through `ConfigWriterService`,
 * the only one that writes here.
 */

/** A change of one setting of the open configuration, for `identity` (`AuthenticationService.identity`). */
export interface IConfigOperation {
  key: TSettingKey;
  value: unknown;
  identity: string;
  location: IEntryLocation;
}

/**
 * A change of the open configuration's dashboards, for `identity`: its JSON Patch (paths from the configuration's
 * root), and the list after it.
 */
export interface IDashboardsOperation {
  patch: IJsonPatchOperation[];
  dashboards: Dashboard[];
  identity: string;
  location: IEntryLocation;
}

/** Longest wait for an answer to a read: a server that takes the request and never answers must not hold KIP. */
export const READ_TIMEOUT_MS = 30_000;

/** The client calls the storage makes to read: also for a look without a session (`SignInCheckService`). */
export type TReader = Pick<ApplicationDataApiClientService, 'read' | 'listKeys'>;
/** The client calls the storage makes. */
export type TClient = TReader & Pick<ApplicationDataApiClientService, 'write' | 'patch'>;

/**
 * How a save of changes ended, for `ConfigWriterService`: each storage says it in these words, so the writer knows no
 * protocol. `conflict`: the entry changed elsewhere (CF-P1). `retry`: it may pass later. `refused`: it will not pass.
 * `cancelled`: the session is over.
 */
export type TWriteResult = { kind: 'saved' } | { kind: 'conflict' | 'retry' | 'refused' | 'cancelled'; error: ISkHttpError };

/** A collection of named configurations: the profiles of a session, or Global's templates. */
export interface ICollection {
  /** Saves the changes of one entry, all or nothing. */
  write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<TWriteResult>;
  /** The ids, and the names as they are kept; none when the file or the collection is missing. */
  list(): Promise<ISkHttpResult<IEntryRef[]>>;
  /** One whole entry. */
  read(id: string): Promise<ISkHttpResult<INamedConfig>>;
  /** Saves one whole entry, new or not; the others stay as they are. */
  save(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>>;
  /** Gives an entry another name. */
  rename(id: string, name: string): Promise<ISkHttpResult<unknown>>;
  /** Deletes an entry. */
  remove(id: string): Promise<ISkHttpResult<unknown>>;
}

/** The profiles of a session, and which one is open. */
export interface IProfilesStorage extends ICollection {
  /** The id the file says is open; null when it says none. */
  readOpenId(): Promise<ISkHttpResult<string | null>>;
  /** Makes a profile the open one. */
  open(id: string): Promise<ISkHttpResult<unknown>>;
  /** Saves one profile and makes it the open one. */
  saveOpen(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>>;
  /** Replaces all the profiles with these, one of them open. */
  replaceAll(entries: readonly [string, INamedConfig][], openId: string): Promise<ISkHttpResult<unknown>>;
}

/** Global's templates, and the default template. */
export interface ITemplatesStorage extends ICollection {
  /** The default template; null when there is none. */
  readDefault(timeout?: number): Promise<ISkHttpResult<IConfig | null>>;
  /** The id of the template the default template was set from; null when there is none. */
  readDefaultSource(): Promise<ISkHttpResult<string | null>>;
  /** Sets the default template, and the id of its source, in one write. */
  setDefault(config: IConfig, sourceId: string): Promise<ISkHttpResult<unknown>>;
  /** Removes the default template and its source, each whether it is there or not. */
  removeDefault(): Promise<ISkHttpResult<unknown>>;
}

/** This browser's storage, read (`config-loader.ts`): its profiles, and what it kept before profiles. */
export interface IBrowserReaders {
  profiles: Pick<IProfilesStorage, 'readOpenId' | 'list' | 'read'>;
  /** What it kept before profiles (`readEarlierBrowserConfig()`). */
  earlier(): IConfig | null;
}

/** The storage a session's configuration is read from (`config-loader.ts`). */
export interface IConfigReaders {
  profiles: Pick<IProfilesStorage, 'readOpenId' | 'list' | 'read'>;
  /** The files of older KIPs, read only. */
  older: TReader;
}

const SAVED: ISkHttpResult<unknown> = { ok: true, statusCode: 200, data: null };
const WRITTEN: TWriteResult = { kind: 'saved' };
const SESSION_OVER_ERROR: ISkHttpError = { reason: 'cancelled', message: 'The session is over' };
const SESSION_OVER: ISkHttpResult<never> = { ok: false, error: SESSION_OVER_ERROR };
const NONE: ISkHttpResult<never[]> = { ok: true, statusCode: 200, data: [] };
const NOT_ALLOWED: ISkHttpResult<never> = { ok: false, error: { reason: 'forbidden', message: 'Read-only access cannot change the configurations' } };
const NOT_FOUND: ISkHttpResult<never> = { ok: false, error: { reason: 'not-found', statusCode: 404, message: 'No such configuration' } };

/** A 404 is an answer like another: nothing there. */
function orNull<T>(result: ISkHttpResult<T>): ISkHttpResult<T | null> {
  return !result.ok && result.error.statusCode === 404 ? { ok: true, statusCode: 404, data: null } : result;
}

/** A text read: a value that is no text counts as none. */
function textOf(result: ISkHttpResult<string | null>): ISkHttpResult<string | null> {
  return result.ok ? { ...result, data: typeof result.data === 'string' ? result.data : null } : result;
}

/**
 * The file is not what KIP holds: a dashboard's position test failed, or a member is missing. Signal K answers 409
 * (SignalK/signalk-server#3476); a 2.38 server without it answers 500 with the JSON Patch library's message. A 500
 * on a patch with dashboard changes counts as one too, whatever its message: trying them again could block every
 * later save. A gateway error (502–504, a server restarting) is tried again.
 */
function isConflict({ statusCode = 0, message }: ISkHttpError, withDashboards: boolean): boolean {
  return statusCode === 409
    || (statusCode === 500 && (withDashboards || /Patch test failed|out of bounds|does not exist/i.test(message)));
}

/** A failure that may pass later: no answer, no server yet, or a server error. */
function mayPassLater({ reason, statusCode }: ISkHttpError): boolean {
  return reason === 'network' || reason === 'no-endpoint' || reason === 'unavailable'
    || (reason === 'server' && (statusCode ?? 0) >= 500);
}

/** What the server's answer to a save of changes means. */
function serverWriteResult(result: ISkHttpResult<unknown>, withDashboards: boolean): TWriteResult {
  if (result.ok) return WRITTEN;
  const { error } = result;
  if (error.reason === 'cancelled') return { kind: 'cancelled', error };
  if (isConflict(error, withDashboards)) return { kind: 'conflict', error };
  return { kind: mayPassLater(error) ? 'retry' : 'refused', error };
}

/** The JSON Patch of a batch of changes of the open configuration, from the file's top level. */
function patchOf(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): IJsonPatchOperation[] {
  // `add` sets an object member whether the file has it yet or not; JSON has no `undefined`.
  const settings = operations.map(({ key, value, location }): IJsonPatchOperation =>
    ({ op: 'add', path: entryPointer(location, settingPath(key)), value: value ?? null }));
  const changes = dashboards.flatMap(({ patch, location }) => patch.map(operation => ({
    ...operation,
    path: entryPointer(location, operation.path),
    ...(operation.from !== undefined && { from: entryPointer(location, operation.from) })
  })));
  return [...settings, ...changes];
}

/** A collection in a file of the server: the profiles of a user or device (S1, S2), Global's templates (S3). */
class ServerCollection implements ICollection {
  constructor(protected readonly client: TClient, protected readonly scope: TApplicationDataScope, private readonly collection: TCollection) {}

  public async write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<TWriteResult> {
    return serverWriteResult(await this.client.patch(this.scope, CONFIG_FILE_VERSION, patchOf(operations, dashboards)), dashboards.length > 0);
  }

  public async list(): Promise<ISkHttpResult<IEntryRef[]>> {
    const ids = await this.client.listKeys(this.scope, CONFIG_FILE_VERSION, this.collection, READ_TIMEOUT_MS);
    if (!ids.ok) return ids.error.statusCode === 404 ? NONE : ids;
    const names = await Promise.all(ids.data.map(id =>
      this.client.read<string>(this.scope, CONFIG_FILE_VERSION, entryPath(this.at(id), 'name'), READ_TIMEOUT_MS)));
    return { ok: true, statusCode: 200, data: ids.data.map((id, index) => {
      const name = textOf(names[index]);
      return { id, name: name.ok ? name.data : null };
    }) };
  }

  public read(id: string): Promise<ISkHttpResult<INamedConfig>> {
    return this.client.read<INamedConfig>(this.scope, CONFIG_FILE_VERSION, entryPath(this.at(id)), READ_TIMEOUT_MS);
  }

  public save(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    // At its own path: the file and the collection are made when they are missing, and nothing else changes, such as
    // another device's first profile saved meanwhile.
    return this.client.write(this.scope, CONFIG_FILE_VERSION, entryPath(this.at(id)), entry);
  }

  public rename(id: string, name: string): Promise<ISkHttpResult<unknown>> {
    // `add`: an entry kept without a name gets one.
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, [{ op: 'add', path: entryPointer(this.at(id), '/name'), value: name }]);
  }

  public remove(id: string): Promise<ISkHttpResult<unknown>> {
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, [{ op: 'remove', path: entryPointer(this.at(id)) }]);
  }

  protected at(id: string): IEntryLocation {
    return { collection: this.collection, id };
  }
}

/** The profiles of a user or device on the server (S1, S2). */
export class ServerProfiles extends ServerCollection implements IProfilesStorage {
  constructor(client: TClient) {
    super(client, 'user', PROFILES_KEY);
  }

  public async readOpenId(): Promise<ISkHttpResult<string | null>> {
    return textOf(orNull(await this.client.read<string>(this.scope, CONFIG_FILE_VERSION, ACTIVE_PROFILE_KEY, READ_TIMEOUT_MS)));
  }

  public open(id: string): Promise<ISkHttpResult<unknown>> {
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, [{ op: 'add', path: `/${ACTIVE_PROFILE_KEY}`, value: id }]);
  }

  public async saveOpen(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    // At its own path, which makes the file and the collection when they are missing (a JSON Patch could not), and
    // keeps another device's first profile saved meanwhile. The profile first: without the open id, the profiles
    // open their first one; tried again, the same id is written.
    const saved = await this.save(id, entry);
    return saved.ok ? this.open(id) : saved;
  }

  public replaceAll(entries: readonly [string, INamedConfig][], openId: string): Promise<ISkHttpResult<unknown>> {
    // One patch from the file's top level: it works on a file not there yet, and nothing else in it changes.
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, [
      { op: 'add', path: `/${PROFILES_KEY}`, value: Object.fromEntries(entries) },
      { op: 'add', path: `/${ACTIVE_PROFILE_KEY}`, value: openId }
    ]);
  }
}

/** A client whose reads go to `reader`, and whose writes are refused. */
function readOnlyClient(reader: TReader): TClient {
  return {
    read: <T>(scope: TApplicationDataScope, version: number | string, path?: string, timeout?: number) => reader.read<T>(scope, version, path, timeout),
    listKeys: (scope, version, path, timeout) => reader.listKeys(scope, version, path, timeout),
    write: () => Promise.resolve(NOT_ALLOWED),
    patch: () => Promise.resolve(NOT_ALLOWED)
  };
}

/**
 * The profiles of a read-only account or device (S5): read from the server; the changes of the open one last until
 * KIP reloads, and the other writes are refused.
 */
export class ReadOnlyProfiles extends ServerProfiles {
  constructor(reader: TReader) {
    super(readOnlyClient(reader));
  }

  public override write(): Promise<TWriteResult> {
    return Promise.resolve(WRITTEN);
  }
}

/** Global's templates and the default template (S3), whatever the session's storage: anyone who may read Global. */
export class GlobalTemplates extends ServerCollection implements ITemplatesStorage {
  constructor(client: TClient) {
    super(client, 'global', TEMPLATES_KEY);
  }

  public async readDefault(timeout = READ_TIMEOUT_MS): Promise<ISkHttpResult<IConfig | null>> {
    return orNull(await this.client.read<IConfig>(this.scope, CONFIG_FILE_VERSION, DEFAULT_TEMPLATE_KEY, timeout));
  }

  public async readDefaultSource(): Promise<ISkHttpResult<string | null>> {
    return textOf(orNull(await this.client.read<string>(this.scope, CONFIG_FILE_VERSION, DEFAULT_TEMPLATE_SOURCE_KEY, READ_TIMEOUT_MS)));
  }

  public setDefault(config: IConfig, sourceId: string): Promise<ISkHttpResult<unknown>> {
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, [
      { op: 'add', path: `/${DEFAULT_TEMPLATE_KEY}`, value: config },
      { op: 'add', path: `/${DEFAULT_TEMPLATE_SOURCE_KEY}`, value: sourceId }
    ]);
  }

  public removeDefault(): Promise<ISkHttpResult<unknown>> {
    // `add` first: `remove` alone fails on a member that is not there.
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, [DEFAULT_TEMPLATE_KEY, DEFAULT_TEMPLATE_SOURCE_KEY].flatMap((key): IJsonPatchOperation[] =>
      [{ op: 'add', path: `/${key}`, value: null }, { op: 'remove', path: `/${key}` }]));
  }
}

/**
 * The reads of a user's or device's configuration on the server, with a reader of its own: for a look without a
 * session (`SignInCheckService`). They write nothing.
 *
 * @param reader The reads.
 * @returns The readers.
 * @example const found = await loadFromServer(serverReaders(tokenReader(http, v1Url, token, 10_000, absent)));
 */
export function serverReaders(reader: TReader): IConfigReaders {
  return { profiles: new ServerProfiles(readOnlyClient(reader)), older: reader };
}

/** What this browser keeps of its profiles under its index key: the open one, and the ids in their order. */
interface IBrowserIndex {
  activeProfile?: string;
  ids: string[];
}

/** Where this browser keeps a profile: one key each, so that a change rewrites that profile only. */
const profileKey = (id: string): string => `${BROWSER_PROFILE_PREFIX}${id}`;

/**
 * This browser's profiles (S4): an index key, and one key per profile. A change rewrites the profile it changes;
 * what makes or deletes profiles writes them first and the index last, so that the index never names a profile that
 * is not there. Nothing is read or written once the session is over (`isOver`).
 */
export class BrowserProfiles implements IProfilesStorage {
  constructor(private readonly isOver: () => boolean = () => false) {}

  public write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<TWriteResult> {
    if (this.isOver()) return Promise.resolve({ kind: 'cancelled', error: SESSION_OVER_ERROR });
    const index = readIndex();
    const changed = new Map<string, INamedConfig>();
    const entry = (id: string): INamedConfig | null => {
      if (!changed.has(id)) {
        const kept = index?.ids.includes(id) ? readProfile(id) : null;
        if (!kept) return null;
        changed.set(id, kept);
      }
      return changed.get(id)!;
    };
    for (const { key, value, location } of operations) {
      const profile = entry(location.id);
      // Deleted meanwhile (another tab): a conflict, as the server's answer to a patch on a missing member.
      if (!profile) return Promise.resolve({ kind: 'conflict', error: { reason: 'not-found', message: 'The profile changed in another tab' } });
      set(profile, settingPath(key).split('/').slice(1), value);
    }
    // Nothing else writes this browser's dashboards: the list after the last change of a profile is its whole change.
    for (const { location, dashboards: list } of dashboards) {
      const profile = entry(location.id);
      if (!profile) return Promise.resolve({ kind: 'conflict', error: { reason: 'not-found', message: 'The profile changed in another tab' } });
      profile.dashboards = list;
    }
    const written = keep([...changed].map(([id, profile]) => [profileKey(id), profile]));
    return Promise.resolve(written.ok ? WRITTEN : { kind: 'refused', error: written.error });
  }

  public list(): Promise<ISkHttpResult<IEntryRef[]>> {
    return this.answer(() => (readIndex()?.ids ?? []).flatMap(id => {
      const entry = readProfile(id);
      return entry ? [{ id, name: typeof entry.name === 'string' ? entry.name : null }] : [];
    }));
  }

  public read(id: string): Promise<ISkHttpResult<INamedConfig>> {
    if (this.isOver()) return Promise.resolve(SESSION_OVER);
    // Read from the key each time: a copy of its own.
    const entry = readIndex()?.ids.includes(id) ? readProfile(id) : null;
    return Promise.resolve(entry ? { ok: true, statusCode: 200, data: entry } : NOT_FOUND);
  }

  public readOpenId(): Promise<ISkHttpResult<string | null>> {
    return this.answer(() => readIndex()?.activeProfile ?? null);
  }

  public save(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    return this.change(index => [[[profileKey(id), entry]], index.ids.includes(id) ? null : { ...index, ids: [...index.ids, id] }]);
  }

  public rename(id: string, name: string): Promise<ISkHttpResult<unknown>> {
    return this.change(index => {
      const entry = index.ids.includes(id) ? readProfile(id) : null;
      return entry ? [[[profileKey(id), { ...entry, name }]], null] : null;
    });
  }

  public remove(id: string): Promise<ISkHttpResult<unknown>> {
    return this.change(index => index.ids.includes(id) ? [[], { ...index, ids: index.ids.filter(other => other !== id) }, [id]] : null);
  }

  public open(id: string): Promise<ISkHttpResult<unknown>> {
    return this.change(index => index.ids.includes(id) ? [[], { ...index, activeProfile: id }] : null);
  }

  public saveOpen(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    return this.change(index => [[[profileKey(id), entry]], { activeProfile: id, ids: index.ids.includes(id) ? index.ids : [...index.ids, id] }]);
  }

  public replaceAll(entries: readonly [string, INamedConfig][], openId: string): Promise<ISkHttpResult<unknown>> {
    return this.change(index => {
      const ids = entries.map(([id]) => id);
      return [entries.map(([id, entry]) => [profileKey(id), entry]), { activeProfile: openId, ids }, index.ids.filter(id => !ids.includes(id))];
    });
  }

  private answer<T>(read: () => T): Promise<ISkHttpResult<T>> {
    return Promise.resolve(this.isOver() ? SESSION_OVER : { ok: true, statusCode: 200, data: read() });
  }

  /**
   * One change of this browser's profiles: the profiles it writes, then the index, then the profiles it deletes. A
   * profile written for a change that fails is taken away again. Refused when the quota is exceeded, or storage is
   * off in private mode; `null` from `plan` means the profile is not there.
   */
  private change(plan: (index: IBrowserIndex) => [[string, INamedConfig][], IBrowserIndex | null, string[]?] | null): Promise<ISkHttpResult<unknown>> {
    if (this.isOver()) return Promise.resolve(SESSION_OVER);
    try {
      const index = readIndex() ?? { ids: [] };
      const planned = plan(index);
      if (!planned) return Promise.resolve(NOT_FOUND);
      const [profiles, newIndex, deleted = []] = planned;
      const before = profiles.map(([key]) => [key, localStorage.getItem(key)] as const);
      const written = keep([...profiles, ...(newIndex ? [[BROWSER_PROFILES_KEY, newIndex] as [string, unknown]] : [])]);
      if (!written.ok) {
        for (const [key, value] of before) {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        }
        return Promise.resolve(written);
      }
      for (const id of deleted) localStorage.removeItem(profileKey(id));
      return Promise.resolve(SAVED);
    } catch (error) {
      // Storage off (private mode, blocked site data), or a rollback refused.
      return Promise.resolve({ ok: false, error: { reason: 'bad-response', message: String(error) } });
    }
  }
}

/** Writes values in this browser, in order; refused when the quota is exceeded, or storage is off in private mode. */
function keep(values: readonly [string, unknown][]): ISkHttpResult<unknown> {
  try {
    for (const [key, value] of values) localStorage.setItem(key, JSON.stringify(value));
    return SAVED;
  } catch (error) {
    return { ok: false, error: { reason: 'bad-response', message: String(error) } };
  }
}

/** This browser's index of its profiles; null when it keeps none KIP can read. */
function readIndex(): IBrowserIndex | null {
  const index = readStoredJson(BROWSER_PROFILES_KEY) as IBrowserIndex | null;
  return isPlainObject(index) && Array.isArray(index?.ids) && index.ids.every(id => typeof id === 'string') ? index : null;
}

/** One profile this browser keeps; null when there is none KIP can read. */
function readProfile(id: string): INamedConfig | null {
  const entry = readStoredJson(profileKey(id));
  return isPlainObject(entry) ? entry as INamedConfig : null;
}

/**
 * Reads this browser's profiles, as they are kept.
 *
 * @returns The profiles, or null when this browser keeps none KIP can read.
 * @example const file = readBrowserProfiles();
 */
export function readBrowserProfiles(): IProfilesFile | null {
  const index = readIndex();
  if (!index) return null;
  const profiles = Object.fromEntries(index.ids.flatMap(id => {
    const entry = readProfile(id);
    return entry ? [[id, entry]] : [];
  }));
  return { ...(index.activeProfile !== undefined && { activeProfile: index.activeProfile }), profiles };
}

/**
 * The configuration a browser kept before profiles, as KIP 4 did (`appConfig`, `themeConfig`, `dashboardsConfig`).
 * Those keys are only read: they stay as they were.
 *
 * @returns It, or null when this browser has none.
 * @example const earlier = readEarlierBrowserConfig();
 */
export function readEarlierBrowserConfig(): IConfig | null {
  const app = readStoredJson('appConfig') as IConfig['app'];
  if (!app) return null;
  const dashboards = readStoredJson('dashboardsConfig');
  return { app, theme: readStoredJson('themeConfig') as IConfig['theme'], dashboards: Array.isArray(dashboards) ? dashboards : [] };
}

/** A JSON value kept in this browser; null when there is none or it cannot be read. */
function readStoredJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

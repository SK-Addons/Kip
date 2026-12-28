import { set } from 'lodash-es';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ApplicationDataApiClientService, IJsonPatchOperation, TApplicationDataScope } from './application-data-api-client.service';
import type { Dashboard } from '../dashboard/dashboard.service';
import { CONFIG_FILE_VERSION } from './config-file';
import {
  ACTIVE_PROFILE_KEY, BROWSER_PROFILES_KEY, DEFAULT_TEMPLATE_KEY, DEFAULT_TEMPLATE_SOURCE_KEY, entryPath, entryPointer, IEntryLocation,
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

/** A collection of named configurations: the profiles of a session, or Global's templates. */
export interface ICollection {
  /** Saves the changes of the one open, all or nothing. */
  write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<ISkHttpResult<unknown>>;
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
  templates: Pick<ITemplatesStorage, 'readDefault'>;
  /** The files of older KIPs, read only. */
  older: TReader;
}

const SAVED: ISkHttpResult<unknown> = { ok: true, statusCode: 200, data: null };
const NONE: ISkHttpResult<never[]> = { ok: true, statusCode: 200, data: [] };
const NOT_ALLOWED: ISkHttpResult<never> = { ok: false, error: { reason: 'forbidden', message: 'Read-only access cannot change the configurations' } };
const NOT_FOUND: ISkHttpResult<never> = { ok: false, error: { reason: 'not-found', statusCode: 404, message: 'No such configuration' } };
/** A change of a profile another tab deleted: as the server's answer to a patch on a missing member, a conflict. */
const GONE: ISkHttpResult<never> = { ok: false, error: { reason: 'server', statusCode: 409, message: 'The profile changed in another tab' } };

/** A 404 is an answer like another: nothing there. */
function orNull<T>(result: ISkHttpResult<T>): ISkHttpResult<T | null> {
  return !result.ok && result.error.statusCode === 404 ? { ok: true, statusCode: 404, data: null } : result;
}

/** A text read: a value that is no text counts as none. */
function textOf(result: ISkHttpResult<string | null>): ISkHttpResult<string | null> {
  return result.ok ? { ...result, data: typeof result.data === 'string' ? result.data : null } : result;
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

  public write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<ISkHttpResult<unknown>> {
    return this.client.patch(this.scope, CONFIG_FILE_VERSION, patchOf(operations, dashboards));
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
    return textOf(orNull(await this.client.read<string>('user', CONFIG_FILE_VERSION, ACTIVE_PROFILE_KEY, READ_TIMEOUT_MS)));
  }

  public open(id: string): Promise<ISkHttpResult<unknown>> {
    return this.client.patch('user', CONFIG_FILE_VERSION, [{ op: 'add', path: `/${ACTIVE_PROFILE_KEY}`, value: id }]);
  }

  public async saveOpen(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    // The profile first: without the open id, the profiles open their first one; tried again, the same id is written.
    const saved = await this.save(id, entry);
    return saved.ok ? this.open(id) : saved;
  }

  public async replaceAll(entries: readonly [string, INamedConfig][], openId: string): Promise<ISkHttpResult<unknown>> {
    // The whole collection at once: they are all there, or none of them, then the open id.
    const written = await this.client.write('user', CONFIG_FILE_VERSION, PROFILES_KEY, Object.fromEntries(entries));
    return written.ok ? this.open(openId) : written;
  }
}

/** The profiles of a read-only account or device (S5): read from the server, changes last until KIP reloads. */
export class ReadOnlyProfiles extends ServerProfiles {
  public override write(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(SAVED);
  }

  public override save(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(NOT_ALLOWED);
  }

  public override rename(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(NOT_ALLOWED);
  }

  public override remove(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(NOT_ALLOWED);
  }

  public override open(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(NOT_ALLOWED);
  }

  public override replaceAll(): Promise<ISkHttpResult<unknown>> {
    return Promise.resolve(NOT_ALLOWED);
  }
}

/** Global's templates and the default template (S3), whatever the session's storage: anyone who may read Global. */
export class GlobalTemplates extends ServerCollection implements ITemplatesStorage {
  constructor(client: TClient) {
    super(client, 'global', TEMPLATES_KEY);
  }

  public async readDefault(timeout = READ_TIMEOUT_MS): Promise<ISkHttpResult<IConfig | null>> {
    return orNull(await this.client.read<IConfig>('global', CONFIG_FILE_VERSION, DEFAULT_TEMPLATE_KEY, timeout));
  }

  public async readDefaultSource(): Promise<ISkHttpResult<string | null>> {
    return textOf(orNull(await this.client.read<string>('global', CONFIG_FILE_VERSION, DEFAULT_TEMPLATE_SOURCE_KEY, READ_TIMEOUT_MS)));
  }

  public setDefault(config: IConfig, sourceId: string): Promise<ISkHttpResult<unknown>> {
    return this.client.patch('global', CONFIG_FILE_VERSION, [
      { op: 'add', path: `/${DEFAULT_TEMPLATE_KEY}`, value: config },
      { op: 'add', path: `/${DEFAULT_TEMPLATE_SOURCE_KEY}`, value: sourceId }
    ]);
  }

  public removeDefault(): Promise<ISkHttpResult<unknown>> {
    // `add` first: `remove` alone fails on a member that is not there.
    return this.client.patch('global', CONFIG_FILE_VERSION, [DEFAULT_TEMPLATE_KEY, DEFAULT_TEMPLATE_SOURCE_KEY].flatMap((key): IJsonPatchOperation[] =>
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
  const client: TClient = {
    read: reader.read.bind(reader),
    listKeys: reader.listKeys.bind(reader),
    write: () => Promise.resolve(NOT_ALLOWED),
    patch: () => Promise.resolve(NOT_ALLOWED)
  };
  return { profiles: new ServerProfiles(client), templates: new GlobalTemplates(client), older: reader };
}

/** This browser's profiles (S4), all under one key: each change rewrites them, all or nothing. */
export class BrowserProfiles implements IProfilesStorage {
  public write(operations: readonly IConfigOperation[], dashboards: readonly IDashboardsOperation[]): Promise<ISkHttpResult<unknown>> {
    return change(file => {
      for (const { key, value, location } of operations) set(profileIn(file, location.id), settingPath(key).split('/').slice(1), value);
      // Nothing else writes this browser's dashboards: the list after the last change is the whole change.
      const last = dashboards.at(-1);
      if (last) profileIn(file, last.location.id).dashboards = last.dashboards;
    });
  }

  public list(): Promise<ISkHttpResult<IEntryRef[]>> {
    const profiles = readBrowserProfiles()?.profiles ?? {};
    return Promise.resolve({ ok: true, statusCode: 200, data: Object.entries(profiles).map(([id, entry]) => ({ id, name: typeof entry?.name === 'string' ? entry.name : null })) });
  }

  public read(id: string): Promise<ISkHttpResult<INamedConfig>> {
    // Read from the key each time: a copy of its own.
    const entry = readBrowserProfiles()?.profiles?.[id];
    return Promise.resolve(entry ? { ok: true, statusCode: 200, data: entry } : NOT_FOUND);
  }

  public save(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    return change(file => { (file.profiles ??= {})[id] = entry; });
  }

  public rename(id: string, name: string): Promise<ISkHttpResult<unknown>> {
    return change(file => { profileIn(file, id).name = name; });
  }

  public remove(id: string): Promise<ISkHttpResult<unknown>> {
    return change(file => {
      profileIn(file, id);
      delete file.profiles![id];
    });
  }

  public readOpenId(): Promise<ISkHttpResult<string | null>> {
    return Promise.resolve({ ok: true, statusCode: 200, data: readBrowserProfiles()?.activeProfile ?? null });
  }

  public open(id: string): Promise<ISkHttpResult<unknown>> {
    return change(file => {
      profileIn(file, id);
      file.activeProfile = id;
    });
  }

  public saveOpen(id: string, entry: INamedConfig): Promise<ISkHttpResult<unknown>> {
    return change(file => {
      (file.profiles ??= {})[id] = entry;
      file.activeProfile = id;
    });
  }

  public replaceAll(entries: readonly [string, INamedConfig][], openId: string): Promise<ISkHttpResult<unknown>> {
    return change(file => {
      file.profiles = Object.fromEntries(entries);
      file.activeProfile = openId;
    });
  }
}

/** A profile this browser has: a write to one deleted meanwhile (another tab) is a conflict, instead of vanishing. */
function profileIn(file: IProfilesFile, id: string): INamedConfig {
  const entry = file.profiles?.[id];
  if (!entry) throw new NoSuchProfile();
  return entry;
}

class NoSuchProfile extends Error {}

/** Changes this browser's profiles in one write: refused when the quota is exceeded, or storage is off in private mode. */
function change(edit: (file: IProfilesFile) => void): Promise<ISkHttpResult<unknown>> {
  try {
    const file = readBrowserProfiles() ?? {};
    edit(file);
    localStorage.setItem(BROWSER_PROFILES_KEY, JSON.stringify(file));
    return Promise.resolve(SAVED);
  } catch (error) {
    return Promise.resolve(error instanceof NoSuchProfile ? GONE : { ok: false, error: { reason: 'bad-response', message: String(error) } });
  }
}

/**
 * Reads this browser's profiles, as they are kept.
 *
 * @returns The profiles, or null when this browser keeps none KIP can read.
 * @example const file = readBrowserProfiles();
 */
export function readBrowserProfiles(): IProfilesFile | null {
  const file = readStoredJson(BROWSER_PROFILES_KEY) as IProfilesFile | null;
  return file && typeof file === 'object' && file.profiles && typeof file.profiles === 'object' && !Array.isArray(file.profiles) ? file : null;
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

import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import type { MatSnackBarRef } from '@angular/material/snack-bar';
import type { ISkHttpError, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from './application-data-api-client.service';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { ToastService } from '../ui/toast.service';
import { configAccessFor, IConfigAccess, TConfigStorage } from './config-access';
import { READ_ONLY_REFUSED_MESSAGE } from './config-file';
import { IEntryLocation, profileAt, PROFILES_KEY, TCollection, TEMPLATES_KEY } from './config-entries';
import {
  BrowserProfiles, GlobalTemplates, IBrowserReaders, ICollection, IConfigOperation, IConfigReaders, IDashboardsOperation, IProfilesStorage, ITemplatesStorage, ReadOnlyProfiles,
  readEarlierBrowserConfig, ServerProfiles
} from './config-targets';

/** A change after a quiet time leaves at once; the changes that follow it within this delay go together. */
const GROUP_DELAY_MS = 500;
/** Waits before trying a failed save again; the last one repeats. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
/** After failing this long, a save failure is told to the user. */
const NOT_SAVED_NOTICE_AFTER_MS = 60_000;
const NOT_SAVED_MESSAGE = 'Changes not saved: the server cannot be reached. KIP keeps trying.';
const REFUSED_MESSAGE = 'Changes not saved: the server refused them.';
const SESSION_OVER: ISkHttpResult<never> = { ok: false, error: { reason: 'cancelled', message: 'The session is over' } };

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

/** One entry, as a key. */
function entryKey({ collection, id }: IEntryLocation): string {
  return `${collection}/${id}`;
}

/** Where a setting waits: one change per entry and setting. */
function pendingKey(operation: IConfigOperation): string {
  return `${entryKey(operation.location)}\n${operation.key}`;
}

/** A failure that may pass later: no answer, no server yet, or a server error. */
function mayPassLater({ reason, statusCode }: ISkHttpError): boolean {
  return reason === 'network' || reason === 'no-endpoint' || reason === 'unavailable'
    || (reason === 'server' && (statusCode ?? 0) >= 500);
}

/**
 * The only door to where the configurations are kept: it reads and writes, and knows no rule (`ConfigService` decides).
 * Profiles go where the session's access says: the server, this browser, or nowhere for read-only access. Templates
 * are Global's, on the server.
 *
 * It saves the open configuration's changes. A change leaves at once; on the server, changes that follow it quickly (a slider) go
 * together in one request, with the last value of each setting. What waits leaves as soon as KIP is hidden (another app or
 * tab, a locked screen, a closing page): a phone may then freeze or end KIP without warning. A request the
 * browser cuts while the page closes is lost, so only a change made in the last half second is at risk.
 * When KIP is shown again, what waits leaves at once.
 *
 * Changes of the dashboards go in order and are never merged; one request may carry them with settings.
 *
 * A save that fails for the network or a server error is tried again, unless a later change of the setting or
 * a replaced configuration supersedes it. A conflict (the file changed on another device) drops what waits and
 * counts in `conflicts`: the entries of the batch refused are read again, and the changes of the others go on. A refusal checks the session again: once it is
 * read-only, changes last until KIP reloads, and the user is told. Any other failure is dropped and told. An
 * operation made for another identity than the session's is dropped. One request carries the changes of one
 * profile or template: a conflict then tells which one changed elsewhere, and the others go on.
 *
 * The other operations on the profiles and templates (`profiles()`, `templates()`) go through the same client queue.
 * A whole entry saved, or deleted, drops the changes that wait for it first: they were made on what it replaces.
 *
 * @example writer.queue([{ key: 'nightModeBrightness', value: 0.3, identity: auth.identity(), location }]);
 */
@Service({ autoProvided: false })
export class ConfigWriterService {
  private readonly auth = inject(AuthenticationService);
  private readonly client = inject(ApplicationDataApiClientService);
  private readonly toast = inject(ToastService);

  /** What the session may do with the configuration. */
  public readonly access = computed<IConfigAccess>(() => configAccessFor(this.auth.session()));

  /** The settings waiting, by entry and key: an entry's changes still go to it once another is open. */
  private readonly pending = signal<ReadonlyMap<string, IConfigOperation>>(new Map());
  private readonly ordered = signal<readonly IDashboardsOperation[]>([]);
  /** The changes of the batch being sent. */
  private readonly inFlight = signal<readonly (IConfigOperation | IDashboardsOperation)[]>([]);
  /** Changes not saved yet. */
  public readonly pendingWrites = computed(() => this.pending().size + this.ordered().length + this.inFlight().length);
  private readonly _conflicts = signal<{ count: number; entries: readonly IEntryLocation[] }>({ count: 0, entries: [] });
  /** Counts the saves refused because the file changed elsewhere: each one asks to read the configuration again. */
  public readonly conflicts = computed(() => this._conflicts().count);
  /** The profiles or templates of the last save refused because they changed elsewhere. */
  public readonly conflictedEntries = computed(() => this._conflicts().entries);
  /** Why the last save failed, until one succeeds. */
  public readonly lastError = signal<string | null>(null);

  private readonly profileStorages: Record<TConfigStorage, IProfilesStorage> = {
    server: new ServerProfiles(this.client),
    'server-read-only': new ReadOnlyProfiles(this.client),
    browser: new BrowserProfiles()
  };
  private readonly templateStorage: ITemplatesStorage = new GlobalTemplates(this.client);
  private active = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private failingSince: number | null = null;
  private lastChangeAt = Number.NEGATIVE_INFINITY;
  private notSavedNotice: MatSnackBarRef<unknown> | null = null;
  /** The entries `discard()` dropped while a batch was being sent: none of their changes is tried again. */
  private droppedInFlight: Set<string> | 'all' = new Set();
  /** The batch being sent and handled, which `flushNow()` waits for: one at a time. */
  private flushing: Promise<void> | null = null;
  private destroyed = false;
  /** Whom the session is for: the writer is created with it. */
  private readonly identity = this.auth.identity();

  constructor() {
    // The session ends: what waits belongs to it and is dropped (the next one reads its own configuration).
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.timer);
      this.notSavedNotice?.dismiss();
    });
    const lifecycle = inject(AppLifecycleService);
    // Hidden: what waits leaves before the page may freeze or end. Shown again: it leaves without waiting.
    effect(() => {
      lifecycle.visible();
      untracked(() => { if (this.hasPending()) this.schedule(0); });
    });
    // Back online: what waits goes now.
    effect(() => {
      if (!this.client.ready()) return;
      untracked(() => { if (this.hasPending()) this.schedule(0); });
    });
    // Saving on the server stopped being allowed (rights lowered): changes now last until KIP reloads.
    let storage = untracked(this.access).storage;
    effect(() => {
      const now = this.access().storage;
      if (storage === 'server' && now === 'server-read-only') {
        untracked(() => this.toast.show(READ_ONLY_REFUSED_MESSAGE, 0, false, 'issue'));
      }
      storage = now;
    });
  }

  /**
   * Starts or pauses saving, as the configuration is ready or not (loading, upgrade required).
   *
   * @param active True to save.
   * @example writer.setActive(status === 'ready');
   */
  public setActive(active: boolean): void {
    this.active = active;
    if (active && this.hasPending()) this.schedule(GROUP_DELAY_MS);
  }

  /**
   * Adds changes to save. A newer change of a setting replaces the one still waiting.
   *
   * @param operations The changes.
   * @example writer.queue([{ key: 'themeName', value: 'night', identity: 'user:skipper', location }]);
   */
  public queue(operations: readonly IConfigOperation[]): void {
    if (operations.length === 0) return;
    const pending = new Map(this.pending());
    for (const operation of operations) pending.set(pendingKey(operation), operation);
    this.pending.set(pending);
    this.scheduleAfterChange();
  }

  /**
   * Adds a change of the dashboards to save, after the ones waiting.
   *
   * @param operation The change.
   * @example writer.queueDashboards({ patch, dashboards, identity: 'user:skipper', location });
   */
  public queueDashboards(operation: IDashboardsOperation): void {
    this.ordered.update(ordered => [...ordered, operation]);
    this.scheduleAfterChange();
  }

  private scheduleAfterChange(): void {
    if (this.access().storage !== 'server') {
      // This browser's storage is written now, in this task: a page closed or reloaded right after keeps the change.
      clearTimeout(this.timer);
      void this.flush();
      return;
    }
    const now = Date.now();
    // Grouping saves requests to the server.
    const quiet = now - this.lastChangeAt >= GROUP_DELAY_MS;
    this.lastChangeAt = now;
    this.schedule(quiet ? 0 : GROUP_DELAY_MS);
  }

  /**
   * Drops the changes not sent yet of an entry, whose whole configuration is about to be replaced: they belong to the
   * one it replaces. Without an entry, all of them.
   *
   * @param location The entry.
   * @example writer.discard({ collection: 'profiles', id }); // before the profile is replaced
   */
  public discard(location?: IEntryLocation): void {
    if (!location) {
      clearTimeout(this.timer);
      this.droppedInFlight = 'all';
      this.pending.set(new Map());
      this.ordered.set([]);
      return;
    }
    const key = entryKey(location);
    if (this.droppedInFlight !== 'all') this.droppedInFlight.add(key);
    this.pending.set(new Map([...this.pending()].filter(([, operation]) => entryKey(operation.location) !== key)));
    this.ordered.update(ordered => ordered.filter(operation => entryKey(operation.location) !== key));
  }

  /**
   * Sends what waits now, and waits for its answer: before another profile opens, so that the changes of this one
   * reach it first (CF-B4).
   *
   * @returns Once what waited is sent and answered; a save that failed stays to be tried again.
   * @example await writer.flushNow();
   */
  public async flushNow(): Promise<void> {
    clearTimeout(this.timer);
    // Until nothing waits that may leave now: a batch carries one collection.
    while (this.flushing || (this.active && !this.sessionOver() && this.hasPendingFor(this.identity))) {
      const before = this.pendingWrites();
      await (this.flushing ?? this.flush());
      if (this.pendingWrites() >= before) return; // what is left waits for a retry
    }
  }

  /**
   * Waits until the server is there, before a read.
   *
   * @returns False when it is not there in time.
   * @example if (!await writer.waitUntilReady()) tellUnreachable();
   */
  public waitUntilReady(): Promise<boolean> {
    return this.client.waitUntilReady();
  }

  /**
   * The reads of the session's configuration: its profiles where its access says, and the files of older KIPs. Nothing is read once the session is over.
   *
   * @returns The readers, for `config-loader.ts`.
   * @example const found = await loadFromServer(writer.readers());
   */
  public readers(): IConfigReaders {
    return {
      profiles: this.profiles(),
      older: {
        read: (scope, version, path, timeout) => this.unlessOver(() => this.client.read(scope, version, path, timeout)),
        listKeys: (scope, version, path, timeout) => this.unlessOver(() => this.client.listKeys(scope, version, path, timeout))
      }
    };
  }

  /**
   * The reads of this browser's storage, whatever the session's access: its profiles, and what it kept before
   * profiles. For this browser's session, and for a first sign-in that offers to keep this browser's dashboards.
   * Nothing is read once the session is over.
   *
   * @returns The readers, for `config-loader.ts`.
   * @example const found = await loadFromBrowser(writer.browserReaders());
   */
  public browserReaders(): IBrowserReaders {
    const browser = this.profileStorages.browser;
    return {
      profiles: {
        readOpenId: () => this.unlessOver(() => browser.readOpenId()),
        list: () => this.unlessOver(() => browser.list()),
        read: id => this.unlessOver(() => browser.read(id))
      },
      earlier: () => this.sessionOver() ? null : readEarlierBrowserConfig()
    };
  }

  /**
   * The session's profiles, where its access says (`profiles-scenarios.md` §3): their reads, and the writes of whole
   * profiles. Nothing is read or written once the session is over: a profile prepared for its user would land in the
   * folder of whoever is there now.
   *
   * @returns The profiles.
   * @example const list = await writer.profiles().list();
   */
  public profiles(): Omit<IProfilesStorage, 'write'> {
    const storage = this.profileStorages[this.access().storage];
    return {
      ...this.collection(storage, PROFILES_KEY),
      readOpenId: () => this.unlessOver(() => storage.readOpenId()),
      open: id => this.unlessOver(() => storage.open(id)),
      saveOpen: (id, entry) => this.unlessOver(() => {
        this.discard(profileAt(id));
        return storage.saveOpen(id, entry);
      }),
      replaceAll: (entries, openId) => this.unlessOver(() => {
        this.discardCollection(PROFILES_KEY);
        return storage.replaceAll(entries, openId);
      })
    };
  }

  /**
   * Global's templates and the default template: their reads, and the writes of whole templates. Nothing is read or
   * written once the session is over.
   *
   * @returns The templates.
   * @example const list = await writer.templates().list();
   */
  public templates(): Omit<ITemplatesStorage, 'write'> {
    const storage = this.templateStorage;
    return {
      ...this.collection(storage, TEMPLATES_KEY),
      readDefault: timeout => this.unlessOver(() => storage.readDefault(timeout)),
      readDefaultSource: () => this.unlessOver(() => storage.readDefaultSource()),
      setDefault: (config, sourceId) => this.unlessOver(() => storage.setDefault(config, sourceId)),
      removeDefault: () => this.unlessOver(() => storage.removeDefault())
    };
  }

  /** The operations every collection has, guarded; a whole entry saved or deleted drops what waits for it. */
  private collection(storage: ICollection, collection: TCollection): Omit<ICollection, 'write'> {
    const at = (id: string): IEntryLocation => ({ collection, id });
    return {
      list: () => this.unlessOver(() => storage.list()),
      read: id => this.unlessOver(() => storage.read(id)),
      save: (id, entry) => this.unlessOver(() => {
        this.discard(at(id));
        return storage.save(id, entry);
      }),
      rename: (id, name) => this.unlessOver(() => storage.rename(id, name)),
      remove: id => this.unlessOver(() => {
        this.discard(at(id));
        return storage.remove(id);
      })
    };
  }

  /** Drops what waits for a whole collection, the batch being sent included: none of it is tried again. */
  private discardCollection(collection: TCollection): void {
    const waiting = [...this.pending().values(), ...this.ordered(), ...this.inFlight()];
    const ids = new Set(waiting.filter(({ location }) => location.collection === collection).map(({ location }) => location.id));
    for (const id of ids) this.discard({ collection, id });
  }

  private unlessOver<T>(run: () => Promise<ISkHttpResult<T>>): Promise<ISkHttpResult<T>> {
    return this.sessionOver() ? Promise.resolve(SESSION_OVER) : run();
  }

  /** Whether this writer's session is over, or about to be: someone else took over, or nobody is there any more. */
  private sessionOver(): boolean {
    return this.destroyed || this.auth.identity() !== this.identity;
  }

  private hasPending(): boolean {
    return this.pending().size > 0 || this.ordered().length > 0;
  }

  private hasPendingFor(identity: string): boolean {
    return [...this.pending().values(), ...this.ordered()].some(operation => operation.identity === identity);
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    if (this.destroyed) return;
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** Sends what waits, once the batch before it is handled (its answer, a retry, a session check). */
  private flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    const flushing = this.sendBatch().finally(() => { if (this.flushing === flushing) this.flushing = null; });
    this.flushing = flushing;
    return flushing;
  }

  private async sendBatch(): Promise<void> {
    if (!this.active || this.sessionOver()) return;
    const { identity } = this;
    const mine = <T extends IConfigOperation | IDashboardsOperation>(operation: T): boolean => operation.identity === identity;
    // Another identity's changes are dropped. Of the others, one entry's go: the first one waiting.
    const all = [...this.pending().values()].filter(mine);
    const allDashboards = this.ordered().filter(mine);
    const first = allDashboards[0]?.location ?? all[0]?.location;
    const key = first ? entryKey(first) : null;
    const inBatch = ({ location }: IConfigOperation | IDashboardsOperation): boolean => entryKey(location) === key;
    const operations = all.filter(inBatch);
    const dashboards = allDashboards.filter(inBatch);
    this.pending.set(new Map(all.filter(operation => !inBatch(operation)).map(operation => [pendingKey(operation), operation])));
    this.ordered.set(allDashboards.filter(operation => !inBatch(operation)));
    if (!first) return;

    this.droppedInFlight = new Set();
    this.inFlight.set([...operations, ...dashboards]);
    const storage = first.collection === PROFILES_KEY ? this.profileStorages[this.access().storage] : this.templateStorage;
    let result: ISkHttpResult<unknown>;
    try {
      result = await storage.write(operations, dashboards);
    } finally {
      this.inFlight.set([]);
    }
    if (this.destroyed) return; // the session ended meanwhile: nothing more to do or tell

    if (result.ok) {
      this.saved();
    } else if (isConflict(result.error, dashboards.length > 0)) {
      this.conflicted(result.error, [...operations, ...dashboards]);
      return;
    } else if (await this.failed(result.error)) {
      const kept = ({ location }: IConfigOperation | IDashboardsOperation): boolean =>
        this.droppedInFlight !== 'all' && !this.droppedInFlight.has(entryKey(location));
      this.retry(operations.filter(kept), dashboards.filter(kept));
      return;
    }
    if (this.hasPending()) this.schedule(GROUP_DELAY_MS);
  }

  private saved(): void {
    this.failures = 0;
    this.failingSince = null;
    this.lastError.set(null);
    this.notSavedNotice?.dismiss();
    this.notSavedNotice = null;
  }

  /** @returns True when the failure may pass later: the operations are then tried again. */
  private async failed(error: ISkHttpError): Promise<boolean> {
    this.lastError.set(error.message);
    if (error.reason === 'cancelled') return false; // the identity changed: these changes belong to the previous one
    if (mayPassLater(error)) return true;
    if (error.reason === 'unauthorized' || error.reason === 'forbidden') {
      // Signed out, or rights lowered: the session tells, and `access` follows it.
      const session = await this.auth.refreshLoginStatus({ force: true });
      if (configAccessFor(session).storage !== 'server') return false;
    }
    console.error('[Config Writer] The server refused the settings', error.message);
    this.toast.show(REFUSED_MESSAGE, 0, false, 'problem');
    return false;
  }

  /**
   * What waits for the entries of a batch refused was made on what changed elsewhere: it is dropped, and they are read
   * again. The changes of the other entries go on.
   */
  private conflicted(error: ISkHttpError, batch: readonly (IConfigOperation | IDashboardsOperation)[]): void {
    console.warn('[Config Writer] The configuration changed elsewhere', error.message);
    const entries = [...new Map(batch.map(({ location }) => [entryKey(location), location])).values()];
    for (const location of entries) this.discard(location);
    this.saved();
    this._conflicts.update(({ count }) => ({ count: count + 1, entries }));
    if (this.hasPending()) this.schedule(GROUP_DELAY_MS);
  }

  private retry(operations: IConfigOperation[], dashboards: readonly IDashboardsOperation[]): void {
    const pending = new Map(this.pending());
    for (const operation of operations) {
      // A later change of the setting, waiting now, supersedes this one.
      if (!pending.has(pendingKey(operation))) pending.set(pendingKey(operation), operation);
    }
    this.pending.set(pending);
    // Changes of the dashboards keep their order: the failed ones go first again.
    this.ordered.update(ordered => [...dashboards, ...ordered]);
    this.failingSince ??= Date.now();
    if (!this.notSavedNotice && Date.now() - this.failingSince >= NOT_SAVED_NOTICE_AFTER_MS) {
      this.notSavedNotice = this.toast.show(NOT_SAVED_MESSAGE, 0, false, 'issue');
    }
    this.schedule(RETRY_DELAYS_MS[Math.min(this.failures++, RETRY_DELAYS_MS.length - 1)]);
  }
}

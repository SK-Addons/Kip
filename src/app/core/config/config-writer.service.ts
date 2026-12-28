import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import type { MatSnackBarRef } from '@angular/material/snack-bar';
import type { ISkHttpError } from '../interfaces/signalk-http.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from './application-data-api-client.service';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { ToastService } from '../ui/toast.service';
import { configAccessFor, IConfigAccess, TConfigStorage } from './config-access';
import { READ_ONLY_REFUSED_MESSAGE } from './config-file';
import { IEntryLocation, PROFILES_KEY, TCollection, TEMPLATES_KEY } from './config-entries';
import {
  BrowserProfiles, GlobalTemplates, IBrowserReaders, ICollection, IConfigOperation, IConfigReaders, IDashboardsOperation, IProfilesStorage, ITemplatesStorage,
  ReadOnlyProfiles, readEarlierBrowserConfig, ServerProfiles, TWriteResult
} from './config-targets';

/** A change after a quiet time leaves at once; the changes that follow it within this delay go together. */
const GROUP_DELAY_MS = 500;
/** Waits before trying a failed save again; the last one repeats. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
/** After failing this long, a save failure is told to the user. */
const NOT_SAVED_NOTICE_AFTER_MS = 60_000;
const NOT_SAVED_MESSAGE = 'Changes not saved: the server cannot be reached. KIP keeps trying.';
const REFUSED_MESSAGE = 'Changes not saved: the server refused them.';
const BROWSER_REFUSED_MESSAGE = 'Changes not saved: this browser’s storage is full or unavailable.';

type TChange = IConfigOperation | IDashboardsOperation;

/** One entry, as a key. */
function entryKey({ collection, id }: IEntryLocation): string {
  return `${collection}/${id}`;
}

/** Where a setting waits: one change per entry and setting. */
function pendingKey(operation: IConfigOperation): string {
  return `${entryKey(operation.location)}\n${operation.key}`;
}

/**
 * The only door to where the configurations are kept: it reads and writes, and knows no rule (`ConfigService` decides).
 * Profiles go where the session's access says: the server, this browser, or nowhere for read-only access. Templates
 * are Global's, on the server. Nothing is read or written once the session is over: the applicationData client, and
 * this browser's storage, refuse it.
 *
 * It saves the changes of the profiles and templates. A change leaves at once; on the server, changes that follow it
 * quickly (a slider) go together in one request, with the last value of each setting. What waits leaves as soon as
 * KIP is hidden (another app or tab, a locked screen, a closing page): a phone may then freeze or end KIP without
 * warning. A request the browser cuts while the page closes is lost, so only a change made in the last half second is
 * at risk. When KIP is shown again, what waits leaves at once.
 *
 * One request carries the changes of one profile or template; changes of the dashboards go in order and are never
 * merged. A save that may pass later is tried again, unless a later change of the setting supersedes it, or the entry
 * was replaced meanwhile. A conflict (the entry changed elsewhere) drops what waits for that entry and counts in
 * `conflicts`; the others' changes go on. A refusal checks the session again: once it is read-only, changes last
 * until KIP reloads, and the user is told. Any other failure is dropped and told. An operation made for another
 * identity than the session's is dropped.
 *
 * A whole entry saved, or deleted, makes the changes made before it stale: they were made on what it replaces, and
 * none of them is sent, or tried again (`discard()`).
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
  private readonly sending = signal(0);
  /** Changes not saved yet. */
  public readonly pendingWrites = computed(() => this.pending().size + this.ordered().length + this.sending());
  private readonly _conflicts = signal<{ count: number; entries: readonly IEntryLocation[] }>({ count: 0, entries: [] });
  /** Counts the saves refused because an entry changed elsewhere: each one asks to read it again. */
  public readonly conflicts = computed(() => this._conflicts().count);
  /** The profiles or templates of the last save refused because they changed elsewhere. */
  public readonly conflictedEntries = computed(() => this._conflicts().entries);
  /** Why the last save failed, until one succeeds. */
  public readonly lastError = signal<string | null>(null);

  private destroyed = false;
  /** Whom the session is for: the writer is created with it. */
  private readonly identity = this.auth.identity();
  private readonly profileStorages: Record<TConfigStorage, IProfilesStorage> = {
    server: new ServerProfiles(this.client),
    'server-read-only': new ReadOnlyProfiles(this.client),
    browser: new BrowserProfiles(() => this.sessionOver())
  };
  private readonly templateStorage: ITemplatesStorage = new GlobalTemplates(this.client);
  /** The storages as the store uses them: a whole entry saved or deleted makes what waits for it stale. */
  private readonly profileDoors: Record<TConfigStorage, Omit<IProfilesStorage, 'write'>> = {
    server: this.profilesDoor(this.profileStorages.server),
    'server-read-only': this.profilesDoor(this.profileStorages['server-read-only']),
    browser: this.profilesDoor(this.profileStorages.browser)
  };
  private readonly templatesDoor: Omit<ITemplatesStorage, 'write'> = {
    ...this.collectionDoor(this.templateStorage, TEMPLATES_KEY),
    readDefault: timeout => this.templateStorage.readDefault(timeout),
    readDefaultSource: () => this.templateStorage.readDefaultSource(),
    setDefault: (config, sourceId) => this.templateStorage.setDefault(config, sourceId),
    removeDefault: () => this.templateStorage.removeDefault()
  };

  /**
   * Counts the replacements of each entry, and of each collection: a change made before the last one is stale.
   * A change keeps what they were when it was queued.
   */
  private readonly generations = new Map<string, number>();
  private readonly stamps = new WeakMap<TChange, string>();
  private active = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private failingSince: number | null = null;
  private lastChangeAt = Number.NEGATIVE_INFINITY;
  private notSavedNotice: MatSnackBarRef<unknown> | null = null;
  /** The batch being sent and handled, which `flushNow()` waits for: one at a time. */
  private flushing: Promise<void> | null = null;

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
    for (const operation of operations) pending.set(pendingKey(operation), this.stamped(operation));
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
    this.ordered.update(ordered => [...ordered, this.stamped(operation)]);
    this.scheduleAfterChange();
  }

  /**
   * Drops the changes of an entry, whose whole configuration is about to be replaced: they belong to the one it
   * replaces, and none of them is sent or tried again, the ones under way included. Without an entry, all of them.
   *
   * @param location The entry.
   * @example writer.discard({ collection: 'profiles', id }); // before the profile is replaced
   */
  public discard(location?: IEntryLocation): void {
    if (location) {
      this.renew(entryKey(location));
    } else {
      clearTimeout(this.timer);
      this.renew(PROFILES_KEY);
      this.renew(TEMPLATES_KEY);
    }
    this.dropStale();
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
    // Until nothing waits that may leave now: a batch carries one entry.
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
   * The reads of the session's configuration: its profiles where its access says, and the files of older KIPs.
   *
   * @returns The readers, for `config-loader.ts`.
   * @example const found = await loadFromServer(writer.readers());
   */
  public readers(): IConfigReaders {
    return { profiles: this.profiles(), older: this.client };
  }

  /**
   * The reads of this browser's storage, whatever the session's access: its profiles, and what it kept before
   * profiles. For this browser's session, and for a first sign-in that offers to keep this browser's dashboards.
   *
   * @returns The readers, for `config-loader.ts`.
   * @example const found = await loadFromBrowser(writer.browserReaders());
   */
  public browserReaders(): IBrowserReaders {
    return { profiles: this.profileStorages.browser, earlier: () => this.sessionOver() ? null : readEarlierBrowserConfig() };
  }

  /**
   * The session's profiles, where its access says (`profiles-scenarios.md` §3): their reads, and the writes of whole
   * profiles.
   *
   * @returns The profiles.
   * @example const list = await writer.profiles().list();
   */
  public profiles(): Omit<IProfilesStorage, 'write'> {
    return this.profileDoors[this.access().storage];
  }

  /**
   * Global's templates and the default template: their reads, and the writes of whole templates.
   *
   * @returns The templates.
   * @example const list = await writer.templates().list();
   */
  public templates(): Omit<ITemplatesStorage, 'write'> {
    return this.templatesDoor;
  }

  private profilesDoor(storage: IProfilesStorage): Omit<IProfilesStorage, 'write'> {
    return {
      ...this.collectionDoor(storage, PROFILES_KEY),
      readOpenId: () => storage.readOpenId(),
      open: id => storage.open(id),
      saveOpen: (id, entry) => {
        this.discard({ collection: PROFILES_KEY, id });
        return storage.saveOpen(id, entry);
      },
      replaceAll: (entries, openId) => {
        this.renew(PROFILES_KEY);
        this.dropStale();
        return storage.replaceAll(entries, openId);
      }
    };
  }

  /** The operations every collection has; a whole entry saved or deleted makes what waits for it stale. */
  private collectionDoor(storage: ICollection, collection: TCollection): Omit<ICollection, 'write'> {
    return {
      list: () => storage.list(),
      read: id => storage.read(id),
      save: (id, entry) => {
        this.discard({ collection, id });
        return storage.save(id, entry);
      },
      rename: (id, name) => storage.rename(id, name),
      remove: id => {
        this.discard({ collection, id });
        return storage.remove(id);
      }
    };
  }

  /** What the generations of an entry and its collection are now. */
  private stampOf(location: IEntryLocation): string {
    return `${this.generations.get(location.collection) ?? 0}:${this.generations.get(entryKey(location)) ?? 0}`;
  }

  private stamped<T extends TChange>(change: T): T {
    this.stamps.set(change, this.stampOf(change.location));
    return change;
  }

  /** Whether a change was made before its entry, or its collection, was last replaced. */
  private stale(change: TChange): boolean {
    return this.stamps.get(change) !== this.stampOf(change.location);
  }

  private renew(key: string): void {
    this.generations.set(key, (this.generations.get(key) ?? 0) + 1);
  }

  private dropStale(): void {
    this.pending.set(new Map([...this.pending()].filter(([, operation]) => !this.stale(operation))));
    this.ordered.update(ordered => ordered.filter(operation => !this.stale(operation)));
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
    const mine = (change: TChange): boolean => change.identity === identity;
    // Another identity's changes are dropped. Of the others, one entry's go: the first one waiting.
    const all = [...this.pending().values()].filter(mine);
    const allDashboards = this.ordered().filter(mine);
    const first = allDashboards[0]?.location ?? all[0]?.location;
    const key = first ? entryKey(first) : null;
    const inBatch = ({ location }: TChange): boolean => entryKey(location) === key;
    const operations = all.filter(inBatch);
    const dashboards = allDashboards.filter(inBatch);
    this.pending.set(new Map(all.filter(operation => !inBatch(operation)).map(operation => [pendingKey(operation), operation])));
    this.ordered.set(allDashboards.filter(operation => !inBatch(operation)));
    if (!first) return;

    const storage: ICollection = first.collection === PROFILES_KEY ? this.profileStorages[this.access().storage] : this.templateStorage;
    this.sending.set(operations.length + dashboards.length);
    let result: TWriteResult;
    try {
      result = await storage.write(operations, dashboards);
    } finally {
      this.sending.set(0);
    }
    if (this.destroyed) return; // the session ended meanwhile: nothing more to do or tell

    switch (result.kind) {
      case 'saved':
        this.saved();
        break;
      case 'conflict':
        this.conflicted(result.error, first);
        break;
      case 'retry':
        this.lastError.set(result.error.message);
        // What was replaced while it was under way is not tried again.
        this.retry(operations.filter(change => !this.stale(change)), dashboards.filter(change => !this.stale(change)));
        return;
      case 'refused':
        await this.refused(result.error);
        break;
      case 'cancelled':
        return; // the session is over: these changes belong to it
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

  /**
   * A save that will not pass: dropped, and told. Refused for the session's rights, KIP checks the session first; once
   * it is read-only, changes last until KIP reloads, and the session's change says so.
   */
  private async refused(error: ISkHttpError): Promise<void> {
    this.lastError.set(error.message);
    if (error.reason === 'unauthorized' || error.reason === 'forbidden') {
      // Signed out, or rights lowered: the session tells, and `access` follows it.
      const session = await this.auth.refreshLoginStatus({ force: true });
      if (configAccessFor(session).storage !== 'server') return;
    }
    console.error('[Config Writer] The changes were refused', error.message);
    this.toast.show(this.access().storage === 'browser' ? BROWSER_REFUSED_MESSAGE : REFUSED_MESSAGE, 0, false, 'problem');
  }

  /** What waits for an entry that changed elsewhere is dropped, and it is read again. The others' changes go on. */
  private conflicted(error: ISkHttpError, location: IEntryLocation): void {
    console.warn('[Config Writer] A configuration changed elsewhere', error.message);
    this.discard(location);
    this.saved();
    this._conflicts.update(({ count }) => ({ count: count + 1, entries: [location] }));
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

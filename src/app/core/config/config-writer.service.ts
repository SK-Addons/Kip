import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import type { MatSnackBarRef } from '@angular/material/snack-bar';
import type { ISkHttpError, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { AppLifecycleService } from '../services/app-lifecycle.service';
import { ToastService } from '../services/toast.service';
import { configAccessFor, IConfigAccess, TConfigStorage } from './config-access';
import { READ_ONLY_REFUSED_MESSAGE } from './config-file';
import type { TSettingKey } from './config-settings';
import { BrowserTarget, IConfigOperation, IConfigTarget, IDashboardsOperation, ReadOnlyTarget, ServerTarget } from './config-targets';

/** A change after a quiet time leaves at once; the changes that follow it within this delay go together. */
const GROUP_DELAY_MS = 500;
/** Waits before trying a failed save again; the last one repeats. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
/** After failing this long, a save failure is told to the user. */
const NOT_SAVED_NOTICE_AFTER_MS = 60_000;
const NOT_SAVED_MESSAGE = 'Changes not saved: the server cannot be reached. KIP keeps trying.';
const REFUSED_MESSAGE = 'Changes not saved: the server refused them.';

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

/**
 * Saves the configuration's changes where the session's access says: the server, this browser, or nowhere
 * for read-only access. A change leaves at once; on the server, changes that follow it quickly (a slider) go
 * together in one request, with the last value of each setting. What waits leaves as soon as KIP is hidden (another app or
 * tab, a locked screen, a closing page): a phone may then freeze or end KIP without warning. A request the
 * browser cuts while the page closes is lost, so only a change made in the last half second is at risk.
 * When KIP is shown again, what waits leaves at once.
 *
 * Changes of the dashboards go in order and are never merged; one request may carry them with settings.
 *
 * A save that fails for the network or a server error is tried again, unless a later change of the setting or
 * a replaced configuration supersedes it. A conflict (the file changed on another device) drops what waits and
 * counts in `conflicts`: the configuration is read again. A refusal checks the session again: once it is
 * read-only, changes last until KIP reloads, and the user is told. Any other failure is dropped and told. An
 * operation made for another identity than the session's is dropped.
 *
 * @example writer.queue([{ key: 'nightModeBrightness', value: 0.3, identity: auth.identity() }]);
 */
@Service({ autoProvided: false })
export class ConfigWriterService {
  private readonly auth = inject(AuthenticationService);
  private readonly client = inject(ApplicationDataApiClientService);
  private readonly toast = inject(ToastService);

  /** What the session may do with the configuration. */
  public readonly access = computed<IConfigAccess>(() => configAccessFor(this.auth.session()));

  private readonly pending = signal<ReadonlyMap<TSettingKey, IConfigOperation>>(new Map());
  private readonly ordered = signal<readonly IDashboardsOperation[]>([]);
  private readonly sending = signal(0);
  /** Changes not saved yet. */
  public readonly pendingWrites = computed(() => this.pending().size + this.ordered().length + this.sending());
  private readonly _conflicts = signal(0);
  /** Counts the saves refused because the file changed elsewhere: each one asks to read the configuration again. */
  public readonly conflicts = this._conflicts.asReadonly();
  /** Why the last save failed, until one succeeds. */
  public readonly lastError = signal<string | null>(null);

  private readonly targets: Record<TConfigStorage, IConfigTarget> = {
    server: new ServerTarget(this.client),
    'server-read-only': new ReadOnlyTarget(),
    browser: new BrowserTarget()
  };
  private active = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private failingSince: number | null = null;
  private lastChangeAt = Number.NEGATIVE_INFINITY;
  private notSavedNotice: MatSnackBarRef<unknown> | null = null;
  /** Counts `discard()` calls: a failed batch sent before one is not tried again. */
  private discards = 0;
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
   * @example writer.queue([{ key: 'themeName', value: 'night', identity: 'user:skipper' }]);
   */
  public queue(operations: readonly IConfigOperation[]): void {
    if (operations.length === 0) return;
    const pending = new Map(this.pending());
    for (const operation of operations) pending.set(operation.key, operation);
    this.pending.set(pending);
    this.scheduleAfterChange();
  }

  /**
   * Adds a change of the dashboards to save, after the ones waiting.
   *
   * @param operation The change.
   * @example writer.queueDashboards({ patch, dashboards, identity: 'user:skipper' });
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
   * Drops the changes not sent yet: the whole configuration is about to be replaced, and they belong to the
   * one it replaces.
   *
   * @example writer.discard(); // before the configuration is replaced
   */
  public discard(): void {
    clearTimeout(this.timer);
    this.discards++;
    this.pending.set(new Map());
    this.ordered.set([]);
  }

  /**
   * Replaces the whole configuration where the session's access says. The changes not sent yet are dropped
   * first: they belong to the configuration this one replaces. Once the session is over, nothing is written: a
   * configuration prepared for its user would replace the one of whoever is there now, on the server or in this browser.
   *
   * @param config The new configuration.
   * @param replaced What it takes the place of, to keep a copy of.
   * @returns The outcome.
   * @example const result = await writer.replace(demoConfig);
   */
  public replace(config: IConfig, replaced?: unknown): Promise<ISkHttpResult<unknown>> {
    this.discard();
    if (this.sessionOver()) {
      return Promise.resolve({ ok: false, error: { reason: 'cancelled', message: 'The session is over' } });
    }
    return this.targets[this.access().storage].replace(config, replaced);
  }

  /** Whether this writer's session is over, or about to be: someone else took over, or nobody is there any more. */
  private sessionOver(): boolean {
    return this.destroyed || this.auth.identity() !== this.identity;
  }

  private hasPending(): boolean {
    return this.pending().size > 0 || this.ordered().length > 0;
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    if (this.destroyed) return;
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async flush(): Promise<void> {
    if (!this.active || this.sending() > 0 || this.sessionOver()) return;
    const { identity } = this;
    const operations = [...this.pending().values()].filter(operation => operation.identity === identity);
    const dashboards = this.ordered().filter(operation => operation.identity === identity);
    this.pending.set(new Map());
    this.ordered.set([]);
    if (operations.length === 0 && dashboards.length === 0) return;

    const discards = this.discards;
    this.sending.set(operations.length + dashboards.length);
    let result: ISkHttpResult<unknown>;
    try {
      result = await this.targets[this.access().storage].write(operations, dashboards);
    } finally {
      this.sending.set(0);
    }
    if (this.destroyed) return; // the session ended meanwhile: nothing more to do or tell

    if (result.ok) {
      this.saved();
    } else if (isConflict(result.error, dashboards.length > 0)) {
      this.conflicted(result.error);
      return;
    } else if (await this.failed(result.error)) {
      if (discards === this.discards) this.retry(operations, dashboards);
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

  /** What waits was made on a file that changed elsewhere: it is dropped, and the configuration is read again. */
  private conflicted(error: ISkHttpError): void {
    console.warn('[Config Writer] The configuration changed elsewhere', error.message);
    this.discard();
    this.saved();
    this._conflicts.update(count => count + 1);
  }

  private retry(operations: IConfigOperation[], dashboards: readonly IDashboardsOperation[]): void {
    const pending = new Map(this.pending());
    for (const operation of operations) {
      // A later change of the setting, waiting now, supersedes this one.
      if (!pending.has(operation.key)) pending.set(operation.key, operation);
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

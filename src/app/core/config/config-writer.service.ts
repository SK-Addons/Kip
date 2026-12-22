import { computed, DestroyRef, effect, inject, Injector, Service, signal, untracked } from '@angular/core';
import type { MatSnackBarRef } from '@angular/material/snack-bar';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { ToastService } from '../services/toast.service';
import { configAccessFor, IConfigAccess, READ_ONLY_ACCESS, TConfigStorage } from './config-access';
import { READ_ONLY_REFUSED_MESSAGE } from './config-file';
import type { TSettingKey } from './config-settings';
import { BrowserTarget, IConfigOperation, IConfigTarget, ReadOnlyTarget, ServerTarget } from './config-targets';

/** A change after a quiet time leaves at once; the changes that follow it within this delay go together. */
const GROUP_DELAY_MS = 500;
/** Waits before trying a failed save again; the last one repeats. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000];
/** After failing this long, a save failure is told to the user. */
const NOT_SAVED_NOTICE_AFTER_MS = 60_000;
const NOT_SAVED_MESSAGE = 'Settings not saved: the server cannot be reached. KIP keeps trying.';

/**
 * Saves the configuration's changes where the session's access says: the server, this browser, or nowhere
 * for read-only access. A change leaves at once; changes that follow it quickly (a slider) go together in one
 * request, with the last value of each setting. What waits leaves when the page is hidden or closed.
 * A save that fails for the network or the server is tried again; a refusal checks the session again.
 * An operation made for another identity than the session's is dropped.
 *
 * @example writer.queue([{ key: 'nightModeBrightness', value: 0.3, identity: auth.identity() }]);
 */
@Service()
export class ConfigWriterService {
  private readonly auth = inject(AuthenticationService);
  private readonly client = inject(ApplicationDataApiClientService);
  // ToastService needs SoundService, which reads the settings: it is taken when a message is shown.
  private readonly injector = inject(Injector);

  /** The server refused a save and the session turned out read-only: saving stops until KIP reloads. */
  private readonly refusedReadOnly = signal(false);
  /** What the session may do with the configuration. */
  public readonly access = computed<IConfigAccess>(() => {
    const access = configAccessFor(this.auth.session());
    return this.refusedReadOnly() && access.storage === 'server' ? READ_ONLY_ACCESS : access;
  });

  private readonly pending = signal<ReadonlyMap<TSettingKey, IConfigOperation>>(new Map());
  private readonly sending = signal(0);
  /** Changes not saved yet. */
  public readonly pendingWrites = computed(() => this.pending().size + this.sending());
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

  constructor() {
    const leave = (): void => { clearTimeout(this.timer); void this.flush(); };
    window.addEventListener('pagehide', leave);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('pagehide', leave));
    // Back online: what waits goes now.
    effect(() => {
      if (this.client.ready() && untracked(this.pending).size > 0) untracked(() => this.schedule(0));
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
    if (active && this.pending().size > 0) this.schedule(GROUP_DELAY_MS);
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
    const now = Date.now();
    const quiet = now - this.lastChangeAt >= GROUP_DELAY_MS;
    this.lastChangeAt = now;
    this.schedule(quiet ? 0 : GROUP_DELAY_MS);
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async flush(): Promise<void> {
    if (!this.active || this.sending() > 0) return;
    const identity = this.auth.identity();
    const operations = [...this.pending().values()].filter(operation => operation.identity === identity);
    this.pending.set(new Map());
    if (operations.length === 0) return;

    this.sending.set(operations.length);
    const result = await this.targets[this.access().storage].write(operations);
    this.sending.set(0);

    const retrying = result.ok ? this.saved() : await this.failed(operations, result);
    if (!retrying && this.pending().size > 0) this.schedule(GROUP_DELAY_MS);
  }

  private saved(): false {
    this.failures = 0;
    this.failingSince = null;
    this.lastError.set(null);
    this.notSavedNotice?.dismiss();
    this.notSavedNotice = null;
    return false;
  }

  /** @returns True when the operations are tried again later. */
  private async failed(operations: IConfigOperation[], result: Exclude<ISkHttpResult<unknown>, { ok: true }>): Promise<boolean> {
    const { reason, statusCode, message } = result.error;
    this.lastError.set(message);
    if (reason === 'cancelled' || statusCode === 400 || statusCode === 409) {
      // Not something a retry fixes: the identity changed, or KIP sent a wrong patch.
      if (reason !== 'cancelled') console.error('[Config Writer] The server refused the settings', message);
      return false;
    }
    if (reason === 'unauthorized' || reason === 'forbidden') {
      const session = await this.auth.refreshLoginStatus({ force: true });
      if (configAccessFor(session).storage === 'server-read-only') {
        this.refusedReadOnly.set(true);
        this.injector.get(ToastService).show(READ_ONLY_REFUSED_MESSAGE, 0, false, 'issue');
        return false;
      }
    }
    this.retry(operations);
    return true;
  }

  private retry(operations: IConfigOperation[]): void {
    const pending = new Map(this.pending());
    for (const operation of operations) {
      if (!pending.has(operation.key)) pending.set(operation.key, operation);
    }
    this.pending.set(pending);
    this.failingSince ??= Date.now();
    if (!this.notSavedNotice && Date.now() - this.failingSince >= NOT_SAVED_NOTICE_AFTER_MS) {
      this.notSavedNotice = this.injector.get(ToastService).show(NOT_SAVED_MESSAGE, 0, false, 'issue');
    }
    this.schedule(RETRY_DELAYS_MS[Math.min(this.failures++, RETRY_DELAYS_MS.length - 1)]);
  }
}

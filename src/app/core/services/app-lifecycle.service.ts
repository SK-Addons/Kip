import { Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, Observable, Subject } from 'rxjs';

/** KIP came back in front of the user. */
export interface IAppResume {
  /** How long KIP was hidden, in milliseconds. */
  hiddenForMs: number;
}

/**
 * Whether KIP is in front of the user. The browser hides it when the user switches app or tab, locks the screen, or
 * when the device sleeps; it may then slow down, freeze or suspend KIP. The services that must catch up when KIP comes
 * back (connection, wake lock, ...) follow `resumed$` instead of listening to the browser themselves.
 *
 * @example
 * inject(AppLifecycleService).resumed$
 *   .pipe(takeUntilDestroyed())
 *   .subscribe(({ hiddenForMs }) => console.log(`Back after ${hiddenForMs} ms`));
 */
@Service()
export class AppLifecycleService {
  /** True while KIP is shown. */
  public readonly visible = signal(document.visibilityState === 'visible');
  private readonly resumes = new Subject<IAppResume>();
  /** Emits each time KIP is shown again after being hidden. */
  public readonly resumed$: Observable<IAppResume> = this.resumes.asObservable();
  /** Wall-clock time, since a suspended device does not count the time it sleeps in `performance.now()`. */
  private hiddenAt = this.visible() ? null : Date.now();

  constructor() {
    fromEvent(document, 'visibilitychange')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.onVisibilityChange());
  }

  /**
   * Restarts KIP. Only for a change of identity (#1316) and of this display's own connection settings, until those
   * apply in place: a change of configuration never needs it.
   *
   * @param stayOnPage Reload the page KIP shows now (after a sign-in or sign-out) instead of opening the start page.
   * @example lifecycle.reloadApp(true);
   */
  public reloadApp(stayOnPage = false): void {
    console.log('[App Lifecycle] Reload app');
    // A unit test must not navigate.
    if ((window as { __KIP_TEST__?: boolean }).__KIP_TEST__) return;
    if (stayOnPage) {
      location.reload();
    } else {
      location.replace('./');
    }
  }

  private onVisibilityChange(): void {
    const visible = document.visibilityState === 'visible';
    if (visible === this.visible()) return;
    this.visible.set(visible);

    if (!visible) {
      this.hiddenAt = Date.now();
      return;
    }
    const hiddenForMs = this.hiddenAt === null ? 0 : Math.max(0, Date.now() - this.hiddenAt);
    this.hiddenAt = null;
    this.resumes.next({ hiddenForMs });
  }
}

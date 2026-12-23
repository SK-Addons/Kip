import { effect, inject, OnDestroy, Service, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import screenfull from 'screenfull';
import { ScreenWakeLock } from '../utils/screen-wake-lock.util';
import { AppLifecycleService } from './app-lifecycle.service';
import { UserActivationService } from './user-activation.service';

/**
 * Detects whether the app is running inside an iframe (e.g. Signal K app-dock, Freeboard).
 * When embedded, the host manages fullscreen, so KIP must defer to it (#1062).
 * Accessing `top` across origins throws a SecurityError, which itself means we are embedded.
 */
export function isEmbeddedInIframe(win: { self: unknown; top: unknown } = window): boolean {
  try {
    return win.self !== win.top;
  } catch {
    return true;
  }
}

/**
 * Detects whether KIP was opened as an installed app (Add to Home Screen, Install app), without the browser's bars.
 * Safari on iOS says so with `navigator.standalone`. The other browsers give the manifest's display mode (`fullscreen`)
 * or the one they fell back to. Call it at start: a page made fullscreen later also matches `fullscreen`.
 */
export function isInstalledApp(win: Pick<Window, 'matchMedia' | 'navigator'> = window): boolean {
  if ((win.navigator as { standalone?: boolean }).standalone === true) return true;
  return ['fullscreen', 'standalone', 'minimal-ui'].some(mode => win.matchMedia(`(display-mode: ${mode})`).matches);
}

/**
 * The screen of the device: fullscreen, and keeping the screen on.
 *
 * KIP keeps the screen on while it is fullscreen. By itself, unless the user disabled the wake lock in Settings, it
 * also keeps the screen on while it is installed as an app, and in a browser that cannot go fullscreen (Safari on
 * iPhone), where the user has no other way to ask for it. In an iframe, the page around KIP decides. The browser may refuse until the user touches the screen (Safari): `UserActivationService` then asks the
 * user, and KIP tries again at the touch. The browser also takes the lock back when KIP is hidden: KIP asks again when
 * it comes back.
 *
 * The service outlives the user's session: the session hands it the wake lock setting (`setWakeLockDisabled()`).
 * Until then, it keeps the screen on only in fullscreen.
 */
@Service()
export class ScreenService implements OnDestroy {
  private readonly lifecycle = inject(AppLifecycleService);
  private readonly activation = inject(UserActivationService);
  public readonly fullscreenStatus = signal<boolean>(false);
  public readonly fullscreenSupported = signal<boolean>(true);
  /** True when KIP keeps the screen on by itself, without fullscreen. */
  public readonly autoWakeLock = signal<boolean>(false);
  private readonly embedded = isEmbeddedInIframe();
  private installed = false;
  /** The user's setting, unknown until the session hands it. */
  private readonly wakeLockDisabled = signal<boolean | null>(null);
  private readonly wakeLock = new ScreenWakeLock(() => this.onWakeLockLost());
  private readonly fullscreenChangeHandler = () => {
    this.fullscreenStatus.set(screenfull.isFullscreen);
    void this.syncWakeLock();
  };

  constructor() {
    // Skip side-effectful logic during unit tests to avoid reloads / timers
    const isTest = (window as { __KIP_TEST__?: boolean }).__KIP_TEST__;
    if (isTest) {
      this.fullscreenSupported.set(false);
      return;
    }

    if (this.embedded) {
      // Running inside a host iframe (app-dock, Freeboard, ...). The host owns fullscreen,
      // so hide KIP's control and defer to it (#1062).
      this.fullscreenSupported.set(false);
      console.log('[Screen Service] Running inside an iframe; fullscreen control hidden, deferring to host.');
    } else if (screenfull.isEnabled) {
      screenfull.on('change', this.fullscreenChangeHandler);
    } else {
      this.fullscreenSupported.set(false);
      console.log('[Screen Service] Fullscreen mode is not supported by device/browser.');
    }

    this.installed = isInstalledApp();
    console.log('[Screen Service] Installed as an app:', this.installed);
    effect(() => {
      const disabled = this.wakeLockDisabled();
      untracked(() => {
        this.autoWakeLock.set(disabled === false && !this.embedded && (this.installed || !screenfull.isEnabled));
        void this.syncWakeLock();
      });
    });
    this.lifecycle.resumed$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.syncWakeLock());
    this.activation.activated$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.syncWakeLock(true));
  }

  /**
   * Follows the user's wake lock setting.
   *
   * @param disabled True when the user turned off keeping the screen on by itself.
   * @example screen.setWakeLockDisabled(true);
   */
  public setWakeLockDisabled(disabled: boolean): void {
    this.wakeLockDisabled.set(disabled);
  }

  /** Whether KIP should keep the screen on now. */
  private keepAwake(): boolean {
    return this.autoWakeLock() || (!this.embedded && this.fullscreenStatus());
  }

  /**
   * Takes or gives back the wake lock, as `keepAwake()` says. When the browser refuses, KIP asks the user to touch the
   * screen, unless the request was made during a touch: the browser then refuses for another reason (low battery).
   *
   * @param duringTouch The request is made during the user's touch.
   */
  private async syncWakeLock(duringTouch = false): Promise<void> {
    if (!this.keepAwake()) {
      this.activation.cancel('screen');
      this.wakeLock.release();
      return;
    }
    const held = await this.wakeLock.acquire();
    if (!this.keepAwake()) return; // changed meanwhile: that change synced again
    if (held) {
      this.activation.cancel('screen');
    } else if (duringTouch) {
      console.warn('[Screen Service] The browser does not keep the screen on, even after a touch.');
    } else {
      this.activation.request('screen');
    }
  }

  /** The browser took the lock back. When KIP is hidden, it asks again when it comes back. */
  private onWakeLockLost(): void {
    if (this.lifecycle.visible()) void this.syncWakeLock();
  }

  public toggleFullScreen(): void {
    if (this.embedded) {
      // The host iframe (e.g. app-dock) manages fullscreen; do nothing so we don't hijack it (#1062).
      return;
    }
    if (!screenfull.isEnabled) {
      this.fullscreenSupported.set(false);
      console.log('[Screen Service] Fullscreen mode is not supported by this browser.');
      return;
    }
    if (screenfull.isFullscreen) {
      void screenfull.exit();
      return;
    }
    // Ask for the lock first, during the user's tap: asking for fullscreen uses up the tap in some browsers.
    void this.wakeLock.acquire();
    screenfull.request()
      .catch(error => console.warn('[Screen Service] The browser refused fullscreen:', error))
      .finally(() => void this.syncWakeLock());
  }

  ngOnDestroy(): void {
    // Cleanup screenfull listener (mainly for tests / HMR safety)
    if (screenfull.isEnabled) {
      try { screenfull.off('change', this.fullscreenChangeHandler); } catch { /* ignore */ }
    }
    this.activation.cancel('screen');
    this.wakeLock.release();
  }
}

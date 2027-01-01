import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { AppLifecycleService } from './app-lifecycle.service';
import { fillsScreen, isEmbeddedInIframe, isOpenedAsApp, onDisplayChange } from './platform.util';
import { ScreenWakeLock } from './screen-wake-lock.util';
import { BLOCKED_AFTER_MS, UserActivationService } from './user-activation.service';

/**
 * The screen of the device: fullscreen, and keeping the screen on.
 *
 * KIP offers fullscreen where the browser has it, unless the browser already fills the screen with KIP (a kiosk, an app
 * installed on Android, F11): it would change nothing. A fullscreen window that keeps its tabs still gets the button,
 * which hides them.
 *
 * KIP keeps the screen on while it is fullscreen. By itself, unless the user disabled the wake lock in Settings, it
 * also keeps the screen on while it shows without the browser's bars (installed as an app, a kiosk, F11), and in a
 * browser that cannot go fullscreen (Safari on iPhone), where the user has no other way to ask for it. In an iframe, the
 * page around KIP decides. The browser may refuse until the user touches the screen (Safari): `UserActivationService`
 * then asks the user, and KIP tries again at the touch. The browser also takes the lock back when KIP is hidden: KIP asks
 * again when it comes back.
 *
 * The service outlives the user's session: the session hands it the wake lock setting (`setWakeLockDisabled()`).
 * Until then, it keeps the screen on only in fullscreen.
 */
@Service()
export class ScreenService {
  private readonly lifecycle = inject(AppLifecycleService);
  private readonly activation = inject(UserActivationService);
  /** True while KIP is fullscreen because the user asked KIP for it. */
  public readonly fullscreenStatus = signal<boolean>(false);
  /** True when KIP can offer fullscreen. */
  public readonly fullscreenSupported = signal<boolean>(false);
  private readonly embedded = isEmbeddedInIframe();
  /** The browser can make KIP fullscreen: computers, Android and iPad, not iPhone. */
  private readonly browserHasFullscreen = document.fullscreenEnabled === true;
  private readonly openedAsApp = signal(false);
  /** The user's setting, unknown until the session hands it. */
  private readonly wakeLockDisabled = signal<boolean | null>(null);
  /** True when KIP keeps the screen on by itself, without fullscreen. */
  private readonly autoWakeLock = computed(() =>
    this.wakeLockDisabled() === false && !this.embedded && (this.openedAsApp() || !this.browserHasFullscreen)
  );
  private readonly wakeLock = new ScreenWakeLock(() => this.onWakeLockLost());
  /** Runs while the browser has not answered a request to keep the screen on. */
  private blockedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Skip side-effectful logic during unit tests to avoid reloads / timers
    if ((window as { __KIP_TEST__?: boolean }).__KIP_TEST__) return;

    this.readDisplay();
    console.log(`[Screen Service] Without the browser's bars: ${this.openedAsApp()}, in an iframe: ${this.embedded}, fullscreen offered: ${this.fullscreenSupported()}`);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(onDisplayChange(() => this.readDisplay()));
    fromEvent(document, 'fullscreenchange')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.onFullscreenChange());
    effect(() => {
      this.autoWakeLock();
      untracked(() => void this.syncWakeLock());
    });
    this.lifecycle.resumed$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.syncWakeLock());
    this.activation.activated$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.syncWakeLock(true));
    destroyRef.onDestroy(() => {
      clearTimeout(this.blockedTimer);
      this.activation.cancel('screen');
      this.wakeLock.release();
    });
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

  /** Enters or leaves fullscreen, where KIP offers it. Call it during a tap or a key press: browsers require one. */
  public toggleFullScreen(): void {
    if (!this.fullscreenSupported()) return;
    if (document.fullscreenElement) {
      document.exitFullscreen()
        .catch((error: unknown) => console.warn('[Screen Service] The browser did not leave fullscreen:', error));
      return;
    }
    // Ask for the lock first, during the user's tap: asking for fullscreen uses up the tap in some browsers.
    void this.wakeLock.acquire();
    document.documentElement.requestFullscreen()
      .catch((error: unknown) => console.warn('[Screen Service] The browser refused fullscreen:', error))
      .finally(() => this.onFullscreenChange());
  }

  private onFullscreenChange(): void {
    this.readDisplay();
    void this.syncWakeLock();
  }

  /** Reads how KIP shows now. */
  private readDisplay(): void {
    this.fullscreenStatus.set(!!document.fullscreenElement);
    this.openedAsApp.set(isOpenedAsApp());
    this.fullscreenSupported.set(this.browserHasFullscreen && !this.embedded && !fillsScreen());
  }

  /** Whether KIP should keep the screen on now. */
  private keepAwake(): boolean {
    return this.autoWakeLock() || (!this.embedded && this.fullscreenStatus());
  }

  /**
   * Takes or gives back the wake lock, as `keepAwake()` says. When the browser refuses or does not answer, KIP asks the
   * user to touch the screen, unless the request was made during a touch: the browser then refuses for another reason
   * (low battery).
   *
   * @param duringTouch The request is made during the user's touch.
   */
  private async syncWakeLock(duringTouch = false): Promise<void> {
    clearTimeout(this.blockedTimer);
    if (!this.keepAwake()) {
      this.activation.cancel('screen');
      this.wakeLock.release();
      return;
    }
    if (!duringTouch) {
      this.blockedTimer = setTimeout(() => {
        if (!this.wakeLock.held) this.activation.request('screen');
      }, BLOCKED_AFTER_MS);
    }
    const held = await this.wakeLock.acquire();
    if (!this.keepAwake()) return; // changed meanwhile: that change synced again
    clearTimeout(this.blockedTimer);
    if (held) {
      this.activation.cancel('screen');
    } else if (duringTouch) {
      console.warn('[Screen Service] The browser does not keep the screen on, even after a touch.');
    } else {
      this.activation.request('screen');
    }
  }

  /** The browser took the lock back, or stopped the video. When KIP is hidden, it asks again when it comes back. */
  private onWakeLockLost(): void {
    if (this.lifecycle.visible()) void this.syncWakeLock();
  }
}

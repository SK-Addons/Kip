import { computed, DestroyRef, effect, inject, Service, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, merge } from 'rxjs';
import { AppLifecycleService } from './app-lifecycle.service';
import { displayChanges, fillsScreen, isEmbeddedInIframe, isOpenedAsApp } from './platform.util';
import { ScreenWakeLock } from './screen-wake-lock.util';
import { UserActivationService } from './user-activation.service';

/**
 * The screen of the device: fullscreen, and keeping the screen on. When it offers fullscreen, and when it keeps the screen
 * on: `docs/architecture.md`, App lifecycle and screen. In an iframe, the page around KIP decides.
 *
 * The browser may refuse to keep the screen on until the user touches it: `UserActivationService` then asks the user, and
 * KIP tries again at the touch. The browser also takes the lock back when KIP is hidden: KIP asks again when it comes back.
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
  /** An app in its own window stays one, also when the user makes that window fullscreen. */
  private readonly startedAsApp = isOpenedAsApp() && !fillsScreen();
  /** The user's setting, unknown until the session hands it. */
  private readonly wakeLockDisabled = signal<boolean | null>(null);
  /** Whether KIP should keep the screen on now: in fullscreen, or by itself when the user lets it. */
  private readonly keepAwake = computed(() => !this.embedded && (
    this.fullscreenStatus() || (this.wakeLockDisabled() === false && (this.openedAsApp() || !this.browserHasFullscreen))
  ));
  private readonly wakeLock = new ScreenWakeLock(how => this.onWakeLockLost(how));

  constructor() {
    // Skip side-effectful logic during unit tests to avoid reloads / timers
    if ((window as { __KIP_TEST__?: boolean }).__KIP_TEST__) return;

    this.readDisplay();
    console.log(`[Screen Service] Without the browser's bars: ${this.openedAsApp()}, in an iframe: ${this.embedded}, fullscreen offered: ${this.fullscreenSupported()}`);
    merge(displayChanges(), fromEvent(document, 'fullscreenchange'))
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.readDisplay());
    effect(() => {
      this.keepAwake();
      untracked(() => void this.syncWakeLock());
    });
    this.lifecycle.resumed$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.syncWakeLock());
    this.activation.activated$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.syncWakeLock(true));
    inject(DestroyRef).onDestroy(() => {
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
      .catch((error: unknown) => {
        console.warn('[Screen Service] The browser refused fullscreen:', error);
        void this.syncWakeLock(); // gives the lock back, unless KIP wants it anyway
      });
  }

  /** Reads how KIP shows now. */
  private readDisplay(): void {
    this.fullscreenStatus.set(!!document.fullscreenElement);
    this.openedAsApp.set(this.startedAsApp || isOpenedAsApp());
    this.fullscreenSupported.set(this.browserHasFullscreen && !this.embedded && !fillsScreen());
  }

  /**
   * Takes or gives back the wake lock, as `keepAwake()` says. When the browser refuses or does not answer, KIP asks the
   * user to touch the screen, unless the request was made during a touch: the browser then refuses for another reason
   * (low battery).
   *
   * @param duringTouch The request is made during the user's touch.
   */
  private async syncWakeLock(duringTouch = false): Promise<void> {
    if (!this.keepAwake()) {
      this.activation.cancel('screen');
      this.wakeLock.release();
      return;
    }
    if (!duringTouch) this.activation.requestIfBlocked('screen', () => this.keepAwake() && !this.wakeLock.held);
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

  /**
   * The browser took the lock back, or paused the video. When KIP is hidden, it asks again when it comes back. KIP does not
   * play a paused video again by itself, which could stop the sound of another app: the user decides, with a touch.
   */
  private onWakeLockLost(how: 'released' | 'paused'): void {
    if (!this.lifecycle.visible()) return;
    if (how === 'paused') this.activation.request('screen');
    else void this.syncWakeLock();
  }
}

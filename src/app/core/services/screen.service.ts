import { OnDestroy, Service, signal } from '@angular/core';
import screenfull from 'screenfull';
import NoSleep from '@zakj/no-sleep';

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
 * The screen of the device: fullscreen, and no sleep while KIP is fullscreen or installed as an app.
 */
@Service()
export class ScreenService implements OnDestroy {
  public readonly fullscreenStatus = signal<boolean>(false);
  public readonly fullscreenSupported = signal<boolean>(true);
  private readonly noSleepStatus = signal<boolean>(false);
  private readonly noSleepSupported = signal<boolean>(true);
  private noSleep: { enabled: boolean; enable: () => void; disable: () => void } | null = null;
  private readonly fullscreenChangeHandler = () => {
    this.fullscreenStatus.set(screenfull.isFullscreen);
    if (screenfull.isFullscreen) {
      this.renewNoSleep();
    } else {
      // On exit, disable NoSleep if we enabled it purely for fullscreen
      if (this.noSleep && this.noSleepStatus()) {
        try { this.noSleep.disable(); } catch { /* ignore disable errors */ }
        this.noSleepStatus.set(false);
      }
    }
  };

  constructor() {
    // Skip side-effectful logic during unit tests to avoid reloads / timers
    const isTest = (window as { __KIP_TEST__?: boolean }).__KIP_TEST__;
    if (!isTest) {
      if (isEmbeddedInIframe()) {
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

      this.checkNoSleepSupport();
      if (this.checkPwaMode() && this.noSleepSupported() && !this.noSleepStatus()) {
        this.toggleNoSleep();
      }
    } else {
      // In tests mark features unsupported to short-circuit code paths gracefully
      this.fullscreenSupported.set(false);
      this.noSleepSupported.set(false);
    }
  }

  /**
   * When fullscreen changes, the no-sleep library takes a second wake lock and forgets the first one, which would keep
   * the screen on after fullscreen. It does not when it has no lock: this gives the lock back first, then asks for one.
   * It works because KIP gets the change before the library, which is created later.
   */
  private renewNoSleep(): void {
    if (!this.noSleep?.enabled) return;
    this.noSleep.disable();
    this.noSleep.enable();
  }

  private checkNoSleepSupport(): void {
    try {
      if (!this.noSleep) {
        this.noSleep = new NoSleep();
      }
      if (!this.noSleep || typeof this.noSleep.enable !== 'function' || typeof this.noSleep.disable !== 'function') {
        throw new Error('[Screen Service] NoSleep methods not available');
      }
    } catch (error) {
      this.noSleepSupported.set(false);
      console.warn(`[Screen Service] NoSleep is not supported by this device/browser. Error: ${error}`);
      this.noSleep = null;
    }
  }

  private checkPwaMode(): boolean {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as { standalone?: boolean }).standalone !== undefined;
    console.log('[Screen Service] PWA mode:', isStandalone);
    return isStandalone;
  }

  private toggleNoSleep(): void {
    if (this.noSleepSupported()) {
      if (!this.noSleepStatus()) {
        if (!this.noSleep) this.checkNoSleepSupport();
        try { this.noSleep?.enable(); } catch (e) { console.warn('[Screen Service] Failed to enable NoSleep:', e); }
      } else {
        try { this.noSleep?.disable(); } catch { /* ignore */ }
      }
      this.noSleepStatus.set(!this.noSleepStatus());
      console.log('[Screen Service] NoSleep active:', this.noSleepStatus());
    }
  }

  public toggleFullScreen(): void {
    if (isEmbeddedInIframe()) {
      // The host iframe (e.g. app-dock) manages fullscreen; do nothing so we don't hijack it (#1062).
      return;
    }
    if (screenfull.isEnabled) {
      if (!this.fullscreenStatus()) {
        screenfull.request();
        if (!this.noSleepStatus()) {
          if (!this.noSleep) this.checkNoSleepSupport();
          try { this.noSleep?.enable(); this.noSleepStatus.set(true); } catch { /* enable failed */ }
        }
      } else {
        if (screenfull.isFullscreen) {
          screenfull.exit();
        }
        if (this.noSleepStatus()) { try { this.noSleep?.disable(); } catch { /* ignore */ } this.noSleepStatus.set(false); }
      }
      this.fullscreenStatus.set(!this.fullscreenStatus());
    } else {
      this.fullscreenSupported.set(false);
      console.log('[Screen Service] Fullscreen mode is not supported by this browser.');
    }
  }

  ngOnDestroy(): void {
    // Cleanup screenfull listener (mainly for tests / HMR safety)
    if (screenfull.isEnabled) {
      try { screenfull.off('change', this.fullscreenChangeHandler); } catch { /* ignore */ }
    }
    // Disable NoSleep to release resources
    if (this.noSleep && this.noSleepStatus()) {
      try { this.noSleep.disable(); } catch { /* ignore */ }
    }
    this.noSleep = null;
  }
}

import NoSleep from '@zakj/no-sleep';

/** What KIP uses of the no-sleep library: it plays a hidden video, which some browsers count as activity. */
interface IVideoWakeLock {
  enabled: boolean;
  enable(): Promise<unknown> | void;
  disable(): void;
}

/**
 * Keeps the screen of the device on. It uses the browser's Screen Wake Lock, which exists only in a secure context
 * (HTTPS, or `localhost`). Elsewhere, such as Signal K served over plain HTTP, the no-sleep library plays a hidden
 * video instead, which not every browser counts as activity.
 *
 * The browser may refuse the lock: Safari wants the first request of a page during a tap or a key press, and any
 * browser may refuse on a low battery. It also takes the lock back by itself when the page is hidden, and then calls
 * `onLost`.
 *
 * @example
 * const lock = new ScreenWakeLock(() => console.log('The browser took the lock back'));
 * if (!(await lock.acquire())) console.log('Refused: ask again during a tap');
 * lock.release();
 */
export class ScreenWakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private video: IVideoWakeLock | null = null;
  private pending: Promise<boolean> | null = null;
  private wanted = false;

  /**
   * @param onLost Called when the browser takes the lock back by itself.
   * @param wakeLock The browser's Screen Wake Lock, if it has one.
   * @param createVideo Makes the video that stands in for it.
   */
  constructor(
    private readonly onLost: () => void,
    private readonly wakeLock: WakeLock | undefined = globalThis.navigator?.wakeLock,
    private readonly createVideo: () => IVideoWakeLock = () => new NoSleep() as IVideoWakeLock
  ) {}

  /** True while the screen is kept on. */
  public get held(): boolean {
    return this.wakeLock ? !!this.sentinel && !this.sentinel.released : !!this.video?.enabled;
  }

  /**
   * Keeps the screen on, if it is not already. Call it during a tap or a key press when the browser may want one: the
   * request is made before this function first waits.
   *
   * @returns Whether the screen is kept on.
   */
  public acquire(): Promise<boolean> {
    this.wanted = true;
    if (this.wakeLock && this.held) return Promise.resolve(true);
    this.pending ??= this.request().finally(() => { this.pending = null; });
    return this.pending;
  }

  /** Lets the screen sleep again. */
  public release(): void {
    this.wanted = false;
    const sentinel = this.sentinel;
    this.sentinel = null;
    void sentinel?.release().catch(() => undefined);
    if (this.video?.enabled) this.video.disable();
  }

  private async request(): Promise<boolean> {
    try {
      if (this.wakeLock) {
        const sentinel = await this.wakeLock.request('screen');
        if (!this.wanted) {
          await sentinel.release();
          return false;
        }
        this.sentinel = sentinel;
        sentinel.addEventListener('release', () => this.onSentinelReleased(sentinel), { once: true });
      } else {
        this.video ??= this.createVideo();
        await this.video.enable(); // also when it plays: the browser may have paused it while the page was hidden
        if (!this.wanted) this.video.disable();
      }
    } catch (error) {
      console.warn('[Screen Wake Lock] The browser refused to keep the screen on:', error);
    }
    return this.held;
  }

  private onSentinelReleased(sentinel: WakeLockSentinel): void {
    if (this.sentinel !== sentinel) return; // released by KIP
    this.sentinel = null;
    this.onLost();
  }
}

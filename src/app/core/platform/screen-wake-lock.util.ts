/** A video that keeps the screen on while it plays. */
interface IVideoWakeLock {
  /** True while it plays. */
  readonly enabled: boolean;
  enable(): Promise<void>;
  disable(): void;
}

/** Where the 4-second video goes back to its start, in seconds: early enough for a busy page to do it in time. */
const REWIND_AT_S = 2.5;

/**
 * Plays a small video outside the page: browsers keep the screen on for it. What it needs:
 * - A silent audio track, and not to be muted: else Safari and Chromium let the screen sleep.
 * - 5 seconds at most: Chromium takes a longer one for music, which stops the music of the other apps on Android.
 * - To go back to its start before its end, rather than `loop`, which iOS is reported not to count (zakj/NoSleep.js#5).
 * - One image per second, to stay light.
 */
class AwakeVideo implements IVideoWakeLock {
  private readonly video = document.createElement('video');
  private playing = false;

  /** @param onStopped Called when the browser stops the video, and it does not play again by itself. */
  constructor(private readonly onStopped: () => void) {
    const video = this.video;
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    Object.assign(video.style, { position: 'absolute', left: '-100%', top: '-100%' });
    for (const type of ['mp4', 'webm']) { // the MP4 first: it takes less of the processor
      const source = document.createElement('source');
      source.src = `assets/keep-awake.${type}`;
      source.type = `video/${type}`;
      video.append(source);
    }
    video.addEventListener('timeupdate', () => {
      if (video.currentTime > REWIND_AT_S && !video.ended) video.currentTime = 0; // at its end, `ended` plays it again
    });
    video.addEventListener('ended', () => { // the page was too busy to go back in time
      if (this.playing) this.enable().catch(() => this.onStopped());
    });
    video.addEventListener('pause', () => {
      if (!this.playing || video.ended) return; // stopped by KIP, or about to play again
      this.playing = false;
      this.onStopped();
    });
    document.body.append(video);
  }

  public get enabled(): boolean {
    return this.playing;
  }

  public async enable(): Promise<void> {
    if (this.video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) this.video.load(); // the server was away
    try {
      await this.video.play();
      this.playing = !this.video.paused;
    } catch (error) {
      this.playing = false; // `paused` can say false here: the video did not load
      throw error;
    }
  }

  public disable(): void {
    this.playing = false;
    this.video.pause();
  }
}

/**
 * Keeps the screen of the device on. It uses the browser's Screen Wake Lock, which exists only in a secure context
 * (HTTPS, or `localhost`). Elsewhere, such as Signal K served over plain HTTP, it plays a small hidden
 * video instead.
 *
 * The browser may refuse the lock: Safari wants the first request of a page during a tap or a key press, and any
 * browser may refuse on a low battery. It also takes the lock back by itself when the page is hidden, and the
 * video can stop: `onLost` is then called.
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
   * @param onLost Called when the browser takes the lock back by itself (`released`), or pauses the video (`paused`): for
   *   the sound of another app, which would stop if KIP played it again at once.
   * @param wakeLock The browser's Screen Wake Lock, if it has one.
   * @param createVideo Makes the video that stands in for it.
   */
  constructor(
    private readonly onLost: (how: 'released' | 'paused') => void,
    private readonly wakeLock: WakeLock | undefined = globalThis.navigator?.wakeLock,
    private readonly createVideo: () => IVideoWakeLock = () => new AwakeVideo(() => onLost('paused'))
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
    // A video can wait forever for the user's touch: each request plays it again, so that one made during a touch counts.
    if (!this.wakeLock) return this.request();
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
    this.onLost('released');
  }
}

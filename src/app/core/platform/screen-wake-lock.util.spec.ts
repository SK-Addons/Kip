import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenWakeLock } from './screen-wake-lock.util';

/** A browser lock: it can be released by KIP, or by the browser, which then tells it. */
class FakeSentinel extends EventTarget {
  public released = false;
  public readonly type = 'screen';
  public onrelease = null;
  public release = vi.fn(async () => { this.released = true; });
  public browserTakesItBack(): void {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

const fakeWakeLock = () => {
  const sentinels: FakeSentinel[] = [];
  const wakeLock = {
    request: vi.fn(async () => {
      const sentinel = new FakeSentinel();
      sentinels.push(sentinel);
      return sentinel as unknown as WakeLockSentinel;
    })
  };
  return { wakeLock, sentinels };
};

describe('ScreenWakeLock', () => {
  describe('with the browser Screen Wake Lock', () => {
    it('keeps the screen on, with one lock for several requests', async () => {
      const { wakeLock } = fakeWakeLock();
      const lock = new ScreenWakeLock(vi.fn(), wakeLock as unknown as WakeLock);

      const [first, second] = await Promise.all([lock.acquire(), lock.acquire()]);
      await lock.acquire();

      expect([first, second, lock.held]).toEqual([true, true, true]);
      expect(wakeLock.request).toHaveBeenCalledTimes(1);
    });

    it('makes the request at once, while the tap that asked for it is still going on', () => {
      const { wakeLock } = fakeWakeLock();
      const lock = new ScreenWakeLock(vi.fn(), wakeLock as unknown as WakeLock);

      void lock.acquire();

      expect(wakeLock.request).toHaveBeenCalledTimes(1);
    });

    it('lets the screen sleep again', async () => {
      const { wakeLock, sentinels } = fakeWakeLock();
      const onLost = vi.fn();
      const lock = new ScreenWakeLock(onLost, wakeLock as unknown as WakeLock);
      await lock.acquire();

      lock.release();

      expect(lock.held).toBe(false);
      expect(sentinels[0].release).toHaveBeenCalledTimes(1);
      expect(onLost).not.toHaveBeenCalled();
    });

    it('gives back a lock that arrives after KIP let the screen sleep', async () => {
      const { wakeLock, sentinels } = fakeWakeLock();
      const lock = new ScreenWakeLock(vi.fn(), wakeLock as unknown as WakeLock);

      const acquired = lock.acquire();
      lock.release();

      expect(await acquired).toBe(false);
      expect(sentinels[0].release).toHaveBeenCalledTimes(1);
    });

    it('tells when the browser takes the lock back, and asks for a new one next time', async () => {
      const { wakeLock, sentinels } = fakeWakeLock();
      const onLost = vi.fn();
      const lock = new ScreenWakeLock(onLost, wakeLock as unknown as WakeLock);
      await lock.acquire();

      sentinels[0].browserTakesItBack();

      expect(onLost).toHaveBeenCalledTimes(1);
      expect(lock.held).toBe(false);
      expect(await lock.acquire()).toBe(true);
      expect(wakeLock.request).toHaveBeenCalledTimes(2);
    });

    it('says when the browser refuses', async () => {
      const wakeLock = { request: vi.fn(async () => { throw new DOMException('Permission was denied', 'NotAllowedError'); }) };
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const lock = new ScreenWakeLock(vi.fn(), wakeLock as unknown as WakeLock);

      expect(await lock.acquire()).toBe(false);
      expect(lock.held).toBe(false);
    });
  });

  describe('without it (plain HTTP)', () => {
    const fakeVideo = () => {
      const video = {
        enabled: false,
        enable: vi.fn(async () => { video.enabled = true; }),
        disable: vi.fn(() => { video.enabled = false; })
      };
      return video;
    };

    it('plays the hidden video, and plays it again at each request', async () => {
      const video = fakeVideo();
      const lock = new ScreenWakeLock(vi.fn(), undefined, () => video);

      expect(await lock.acquire()).toBe(true);
      await lock.acquire();

      expect(video.enable).toHaveBeenCalledTimes(2);
    });

    it('stops the video to let the screen sleep again', async () => {
      const video = fakeVideo();
      const lock = new ScreenWakeLock(vi.fn(), undefined, () => video);
      await lock.acquire();

      lock.release();

      expect(video.disable).toHaveBeenCalledTimes(1);
      expect(lock.held).toBe(false);
    });

    describe('the video', () => {
      /** The browser's side of the video, which the test browser cannot play. */
      let paused: boolean;
      let ended: boolean;
      let play: ReturnType<typeof vi.spyOn>;
      const video = () => document.querySelector('video')!;
      const browserStopsIt = () => {
        paused = true;
        video().dispatchEvent(new Event('pause'));
      };

      beforeEach(() => {
        paused = true;
        ended = false;
        vi.spyOn(HTMLMediaElement.prototype, 'ended', 'get').mockImplementation(() => ended);
        vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(browserStopsIt);
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
        play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => { paused = ended = false; });
      });

      afterEach(() => {
        vi.restoreAllMocks();
        video()?.remove();
      });

      it('plays with its sound track on, out of sight', async () => {
        expect(await new ScreenWakeLock(vi.fn(), undefined).acquire()).toBe(true);

        expect([...video().querySelectorAll('source')].map(source => source.getAttribute('src')))
          .toEqual(['assets/keep-awake.mp4', 'assets/keep-awake.webm']);
        expect(video().muted).toBe(false);
        expect(video().getAttribute('aria-hidden')).toBe('true');
      });

      it('goes back to its start before its end', async () => {
        await new ScreenWakeLock(vi.fn(), undefined).acquire();
        video().currentTime = 2.4;
        video().dispatchEvent(new Event('timeupdate'));
        expect(video().currentTime).toBe(2.4);

        video().currentTime = 2.6;
        video().dispatchEvent(new Event('timeupdate'));
        expect(video().currentTime).toBe(0);
      });

      it('plays again by itself when a busy page let it end', async () => {
        const onLost = vi.fn();
        const lock = new ScreenWakeLock(onLost, undefined);
        await lock.acquire();

        ended = true;
        video().currentTime = 4;
        video().dispatchEvent(new Event('timeupdate')); // going back now would hide the end from what follows
        expect(video().currentTime).toBe(4);
        browserStopsIt();
        video().dispatchEvent(new Event('ended'));
        await Promise.resolve();

        expect(play).toHaveBeenCalledTimes(2);
        expect(lock.held).toBe(true);
        expect(onLost).not.toHaveBeenCalled();
      });

      it('does not count as playing when it could not load', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        play.mockImplementation(async () => {
          paused = false; // as browsers do
          throw new DOMException('No source', 'NotSupportedError');
        });

        expect(await new ScreenWakeLock(vi.fn(), undefined).acquire()).toBe(false);
      });

      it('tells when the browser pauses it, and plays again only when asked', async () => {
        const onLost = vi.fn();
        const lock = new ScreenWakeLock(onLost, undefined);
        await lock.acquire();

        browserStopsIt();
        expect(onLost).toHaveBeenCalledExactlyOnceWith('paused');
        expect(play).toHaveBeenCalledTimes(1);
        expect(lock.held).toBe(false);

        expect(await lock.acquire()).toBe(true);
        expect(play).toHaveBeenCalledTimes(2);
      });

      it('says nothing when KIP stops it', async () => {
        const onLost = vi.fn();
        const lock = new ScreenWakeLock(onLost, undefined);
        await lock.acquire();

        lock.release();

        expect(lock.held).toBe(false);
        expect(onLost).not.toHaveBeenCalled();
      });

      it('says when the browser refuses it', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        play.mockImplementation(async () => { throw new DOMException('Blocked', 'NotAllowedError'); });

        expect(await new ScreenWakeLock(vi.fn(), undefined).acquire()).toBe(false);
      });
    });

    it('makes no video until the screen must stay on', () => {
      const createVideo = vi.fn(fakeVideo);
      new ScreenWakeLock(vi.fn(), undefined, createVideo).release();

      expect(createVideo).not.toHaveBeenCalled();
    });
  });
});

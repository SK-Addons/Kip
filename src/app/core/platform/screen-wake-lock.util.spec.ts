import { describe, expect, it, vi } from 'vitest';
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

    it('makes no video until the screen must stay on', () => {
      const createVideo = vi.fn(fakeVideo);
      new ScreenWakeLock(vi.fn(), undefined, createVideo).release();

      expect(createVideo).not.toHaveBeenCalled();
    });
  });
});

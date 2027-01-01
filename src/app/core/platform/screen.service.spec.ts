import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLifecycleService, IAppResume } from './app-lifecycle.service';
import { BLOCKED_AFTER_MS, UserActivationService } from './user-activation.service';
import { ScreenService } from './screen.service';

/** A browser lock: it can be released by KIP, or by the browser, which then tells it. */
class FakeSentinel extends EventTarget {
  public released = false;
  public release = vi.fn(async () => { this.released = true; });
  public browserTakesItBack(): void {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

describe('ScreenService', () => {
  const testWindow = window as unknown as { __KIP_TEST__?: boolean };
  const flag = testWindow.__KIP_TEST__;
  /** The browser's fullscreen, which the test browser does not have. */
  const fake = { request: vi.fn(), exit: vi.fn() };
  const define = (target: object, name: string, value: unknown) => Object.defineProperty(target, name, { configurable: true, value });
  /** The display mode the browser says, and who listens to its changes. */
  let displayMode: string;
  let displayListeners: Set<() => void>;
  const lifecycle = { visible: signal(true), resumed$: new Subject<IAppResume>() };
  let sentinels: FakeSentinel[];
  /** Like Safari: a request is refused outside a tap or a key press. */
  let needsGesture: boolean;
  let inGesture: boolean;
  let request: ReturnType<typeof vi.fn>;

  const held = () => sentinels.filter(sentinel => !sentinel.released).length;
  /** What the browser does: it changes the screen, then tells it. */
  const browserSetsFullscreen = (value: boolean) => {
    define(document, 'fullscreenElement', value ? document.documentElement : null);
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  const browserShowsTabs = (shown: boolean) => {
    for (const [name, value] of Object.entries({ innerWidth: 1280, innerHeight: shown ? 713 : 800, outerWidth: 1280, outerHeight: 800 })) {
      vi.spyOn(window, name as 'innerWidth', 'get').mockReturnValue(value);
    }
    window.dispatchEvent(new Event('resize'));
  };
  const browserSetsDisplayMode = (mode: string) => {
    displayMode = mode;
    displayListeners.forEach(listener => listener());
  };
  /** Lets the service finish what it started: the browser's events never come in the middle. */
  const settle = () => new Promise(resolve => setTimeout(resolve));
  const tap = () => {
    inGesture = true;
    document.dispatchEvent(new Event('pointerup'));
    inGesture = false;
  };
  /** Starts the service; the session hands it the wake lock setting, unless `settingKnown` is false. */
  const create = ({ supported = true, installed = false, settingKnown = true } = {}) => {
    define(document, 'fullscreenEnabled', supported);
    if (installed) displayMode = 'standalone';
    const service = TestBed.inject(ScreenService);
    if (settingKnown) service.setWakeLockDisabled(false);
    return service;
  };

  beforeEach(() => {
    testWindow.__KIP_TEST__ = false; // in the other tests, the service does nothing by itself
    vi.clearAllMocks();
    sentinels = [];
    needsGesture = false;
    inGesture = false;
    lifecycle.visible.set(true);
    request = vi.fn(() => {
      if (needsGesture && !inGesture) return Promise.reject(new DOMException('Permission was denied', 'NotAllowedError'));
      const sentinel = new FakeSentinel();
      sentinels.push(sentinel);
      return Promise.resolve(sentinel);
    });
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    TestBed.configureTestingModule({
      providers: [
        { provide: AppLifecycleService, useValue: lifecycle }
      ]
    });
    displayMode = 'browser';
    displayListeners = new Set();
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
      get matches() { return query === `(display-mode: ${displayMode})`; },
      addEventListener: (_: string, listener: () => void) => displayListeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => displayListeners.delete(listener)
    }) as unknown as MediaQueryList);
    define(document, 'fullscreenElement', null);
    browserShowsTabs(false);
    define(document, 'exitFullscreen', fake.exit);
    define(document.documentElement, 'requestFullscreen', fake.request);
    fake.request.mockImplementation(async () => browserSetsFullscreen(await true));
    fake.exit.mockImplementation(async () => browserSetsFullscreen(await false));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    testWindow.__KIP_TEST__ = flag;
    Reflect.deleteProperty(navigator, 'wakeLock');
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.querySelectorAll('video').forEach(video => video.remove());
    for (const name of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen']) Reflect.deleteProperty(document, name);
    Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  });

  it('keeps the screen on from the start when KIP is installed as an app', async () => {
    create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('keeps the screen on while KIP is fullscreen in a browser', async () => {
    const service = create();
    expect(request).not.toHaveBeenCalled();

    service.toggleFullScreen();
    await vi.waitFor(() => expect(service.fullscreenStatus()).toBe(true));
    await vi.waitFor(() => expect(held()).toBe(1));

    service.toggleFullScreen();
    await vi.waitFor(() => expect(service.fullscreenStatus()).toBe(false));
    await vi.waitFor(() => expect(held()).toBe(0));
    expect(fake.exit).toHaveBeenCalledTimes(1);
  });

  it('asks for the lock during the tap that asks for fullscreen', () => {
    needsGesture = true;
    const service = create();

    inGesture = true;
    service.toggleFullScreen();
    inGesture = false;

    expect(sentinels).toHaveLength(1);
  });

  it('lets the screen sleep again when the user leaves fullscreen without KIP', async () => {
    create().toggleFullScreen();
    await vi.waitFor(() => expect(held()).toBe(1));

    browserSetsFullscreen(false);

    await vi.waitFor(() => expect(held()).toBe(0));
  });

  it('lets the screen sleep again when the browser refuses fullscreen', async () => {
    fake.request.mockImplementation(() => Promise.reject(new Error('refused')));

    create().toggleFullScreen();

    await vi.waitFor(() => expect(sentinels[0]?.release).toHaveBeenCalled());
    expect(held()).toBe(0);
  });

  it('keeps the screen on after fullscreen when KIP is installed as an app', async () => {
    const service = create({ installed: true });
    service.toggleFullScreen();
    await vi.waitFor(() => expect(service.fullscreenStatus()).toBe(true));

    service.toggleFullScreen();
    await vi.waitFor(() => expect(service.fullscreenStatus()).toBe(false));

    expect(held()).toBe(1);
  });

  it('keeps the screen on in a browser that cannot go fullscreen, such as Safari on iPhone', async () => {
    const service = create({ supported: false });

    expect(service.fullscreenSupported()).toBe(false);
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('keeps the screen on by itself only once the user\'s setting is known', async () => {
    const service = create({ installed: true, settingKnown: false });
    await settle();
    expect(request).not.toHaveBeenCalled();

    service.setWakeLockDisabled(false);
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('lets the device sleep when the user disabled the wake lock, but not in fullscreen', async () => {
    const service = create({ installed: true });
    service.setWakeLockDisabled(true);
    await settle();
    expect(request).not.toHaveBeenCalled();

    service.toggleFullScreen();
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('follows the setting when the user changes it', async () => {
    const service = create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));

    service.setWakeLockDisabled(true);
    await vi.waitFor(() => expect(held()).toBe(0));

    service.setWakeLockDisabled(false);
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('asks the user to touch the screen when the browser wants a touch, and tries again at the touch', async () => {
    needsGesture = true;
    create({ installed: true });
    const activation = TestBed.inject(UserActivationService);
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    expect(held()).toBe(0);
    expect(activation.waiting()).toEqual(['screen']);

    tap();

    await vi.waitFor(() => expect(held()).toBe(1));
    expect(activation.waiting()).toEqual([]);
    tap();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does not ask the user again when the browser refuses during a touch', async () => {
    needsGesture = true;
    create({ installed: true });
    const activation = TestBed.inject(UserActivationService);
    await settle();
    request.mockImplementation(() => Promise.reject(new DOMException('Low battery', 'NotAllowedError')));

    tap();
    await settle();

    expect(request).toHaveBeenCalledTimes(2);
    expect(activation.waiting()).toEqual([]);
  });

  it('stops asking the user when the screen no longer needs to stay on', async () => {
    needsGesture = true;
    const service = create();
    const activation = TestBed.inject(UserActivationService);
    fake.request.mockImplementation(async () => browserSetsFullscreen(await true));
    service.toggleFullScreen();
    await vi.waitFor(() => expect(activation.waiting()).toEqual(['screen']));

    browserSetsFullscreen(false);

    await vi.waitFor(() => expect(activation.waiting()).toEqual([]));
  });

  it('asks again when KIP comes back, after the browser took the lock while it was hidden', async () => {
    create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));
    await settle();

    lifecycle.visible.set(false);
    sentinels[0].browserTakesItBack();
    expect(request).toHaveBeenCalledTimes(1);

    lifecycle.visible.set(true);
    lifecycle.resumed$.next({ hiddenForMs: 60_000 });

    await vi.waitFor(() => expect(held()).toBe(1));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('asks again at once when the browser takes the lock while KIP is shown', async () => {
    create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));
    await settle();

    sentinels[0].browserTakesItBack();

    await vi.waitFor(() => expect(held()).toBe(1));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('follows the browser when the user leaves fullscreen without KIP', () => {
    const service = create();
    browserSetsFullscreen(true);
    expect(service.fullscreenStatus()).toBe(true);

    browserSetsFullscreen(false);
    expect(service.fullscreenStatus()).toBe(false);
  });

  it('says when the browser has no fullscreen, and does not ask for it', () => {
    const service = create({ supported: false });
    expect(service.fullscreenSupported()).toBe(false);

    service.toggleFullScreen();
    expect(fake.request).not.toHaveBeenCalled();
  });

  it('hides its fullscreen button in a kiosk, even one the browser tells late, and keeps the screen on', async () => {
    const service = create();
    expect(service.fullscreenSupported()).toBe(true);
    expect(request).not.toHaveBeenCalled();

    browserSetsDisplayMode('fullscreen');

    expect(service.fullscreenSupported()).toBe(false);
    await vi.waitFor(() => expect(held()).toBe(1));
    service.toggleFullScreen();
    expect(fake.request).not.toHaveBeenCalled();
  });

  it('keeps the screen on when the window of the installed app goes fullscreen with its bar', async () => {
    create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));

    browserShowsTabs(true);
    browserSetsDisplayMode('fullscreen');
    await settle();

    expect(held()).toBe(1);
  });

  it('asks for a touch when the browser pauses the video, without playing it again over another app (plain HTTP)', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    let paused = true;
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => { paused = false; });
    create({ installed: true });
    const activation = TestBed.inject(UserActivationService);
    await settle();
    expect(play).toHaveBeenCalledTimes(1);

    paused = true;
    document.querySelector('video:last-of-type')!.dispatchEvent(new Event('pause'));
    expect(play).toHaveBeenCalledTimes(1);
    expect(activation.waiting()).toEqual(['screen']);

    tap();
    await settle();
    expect(play).toHaveBeenCalledTimes(2);
    expect(activation.waiting()).toEqual([]);
  });

  it('follows F11: no button and the screen kept on, until the user leaves it', async () => {
    const service = create();
    browserSetsDisplayMode('fullscreen');
    await vi.waitFor(() => expect(held()).toBe(1));

    browserSetsDisplayMode('browser');

    expect(service.fullscreenSupported()).toBe(true);
    await vi.waitFor(() => expect(held()).toBe(0));
  });

  it('keeps its button in a fullscreen window that still shows its tabs, and follows them', async () => {
    const service = create();
    browserShowsTabs(true);
    browserSetsDisplayMode('fullscreen');
    await settle();
    expect(service.fullscreenSupported()).toBe(true);
    expect(held()).toBe(0);

    browserShowsTabs(false);
    expect(service.fullscreenSupported()).toBe(false);

    browserShowsTabs(true);
    expect(service.fullscreenSupported()).toBe(true);
  });

  it.each(['before', 'after'])('keeps its button while KIP is fullscreen, the display mode told %s', order => {
    const service = create();
    if (order === 'before') browserSetsDisplayMode('fullscreen');
    browserSetsFullscreen(true);
    if (order === 'after') browserSetsDisplayMode('fullscreen');

    expect([service.fullscreenSupported(), service.fullscreenStatus()]).toEqual([true, true]);
  });

  it('asks for a touch when the browser does not answer, and plays the video again during it (plain HTTP)', async () => {
    vi.useFakeTimers();
    Reflect.deleteProperty(navigator, 'wakeLock');
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockReturnValue(new Promise(() => undefined));
    create({ installed: true });
    const activation = TestBed.inject(UserActivationService);
    await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS - 1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(activation.waiting()).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(activation.waiting()).toEqual(['screen']);

    play.mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    tap();
    await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);
    expect(play).toHaveBeenCalledTimes(2);
    expect(activation.waiting()).toEqual([]);
  });

  it('lets the screen sleep again when it goes', async () => {
    create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));
    await settle();

    TestBed.resetTestingModule();

    expect(held()).toBe(0);
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import screenfull from 'screenfull';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLifecycleService, IAppResume } from './app-lifecycle.service';
import { UserActivationService } from './user-activation.service';
import { isEmbeddedInIframe, isInstalledApp, ScreenService } from './screen.service';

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
  /** The test browser has no fullscreen: screenfull is then only `{ isEnabled: false }`. */
  const original = { ...screenfull };
  const fake = { isEnabled: true, isFullscreen: false, on: vi.fn(), off: vi.fn(), request: vi.fn(), exit: vi.fn() };
  const lifecycle = { visible: signal(true), resumed$: new Subject<IAppResume>() };
  let sentinels: FakeSentinel[];
  /** Like Safari: a request is refused outside a tap or a key press. */
  let needsGesture: boolean;
  let inGesture: boolean;
  let request: ReturnType<typeof vi.fn>;

  const held = () => sentinels.filter(sentinel => !sentinel.released).length;
  /** What the browser does: it changes the screen, then tells it. */
  const browserSetsFullscreen = (value: boolean) => {
    Object.assign(screenfull, { isFullscreen: value });
    fake.on.mock.calls.forEach(([, listener]) => listener());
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
    Object.assign(screenfull, { isEnabled: supported });
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: installed } as MediaQueryList);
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
    Object.assign(screenfull, fake);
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
    Object.keys(fake).forEach(key => Reflect.deleteProperty(screenfull, key));
    Object.assign(screenfull, original);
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
    expect(screenfull.exit).toHaveBeenCalledTimes(1);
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
    expect(service.autoWakeLock()).toBe(false);
    expect(request).not.toHaveBeenCalled();

    service.setWakeLockDisabled(false);
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('lets the device sleep when the user disabled the wake lock, but not in fullscreen', async () => {
    const service = create({ installed: true });
    service.setWakeLockDisabled(true);
    await settle();
    expect(service.autoWakeLock()).toBe(false);
    expect(request).not.toHaveBeenCalled();

    service.toggleFullScreen();
    await vi.waitFor(() => expect(held()).toBe(1));
  });

  it('follows the setting when the user changes it', async () => {
    const service = create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));
    expect(service.autoWakeLock()).toBe(true);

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
    expect(screenfull.request).not.toHaveBeenCalled();
  });

  it('lets the screen sleep again when it goes', async () => {
    create({ installed: true });
    await vi.waitFor(() => expect(held()).toBe(1));
    await settle();

    TestBed.resetTestingModule();

    expect(held()).toBe(0);
  });
});

/** Installed from the browser (Add to Home Screen, Install app), KIP has no browser bars. */
describe('isInstalledApp', () => {
  const win = (displayMode: string, standalone?: boolean) => ({
    matchMedia: (query: string) => ({ matches: query === `(display-mode: ${displayMode})` }) as MediaQueryList,
    navigator: { standalone } as unknown as Navigator
  });

  it.each([
    ['on iOS', win('browser', true), true],
    ['on Android, with the fullscreen display of the manifest', win('fullscreen'), true],
    ['where the browser fell back to standalone', win('standalone'), true],
    ['in Safari on iOS', win('browser', false), false],
    ['in a browser', win('browser'), false]
  ])('%s', (_, testWin, expected) => {
    expect(isInstalledApp(testWin)).toBe(expected);
  });
});

/** In an iframe, the page around KIP owns fullscreen (#1062). */
describe('isEmbeddedInIframe', () => {
  it.each([
    ['at the top level', () => { const win = { self: {} as unknown, top: {} as unknown }; win.self = win.top = win; return win; }, false],
    ['in an iframe', () => ({ self: {}, top: {} }), true],
    ['in an iframe of another origin', () => ({ self: {}, get top(): unknown { throw new Error('SecurityError'); } }), true]
  ])('%s', (_, win, expected) => {
    expect(isEmbeddedInIframe(win())).toBe(expected);
  });
});

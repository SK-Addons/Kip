import { TestBed } from '@angular/core/testing';
import screenfull from 'screenfull';
import NoSleepLibrary from '@zakj/no-sleep';
import { afterEach, beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';
import { isEmbeddedInIframe, ScreenService } from './screen.service';

type NoSleep = InstanceType<typeof NoSleepLibrary>;

describe('ScreenService', () => {
  const testWindow = window as unknown as { __KIP_TEST__?: boolean };
  const flag = testWindow.__KIP_TEST__;
  /** The test browser has no fullscreen: screenfull is then only `{ isEnabled: false }`. */
  const original = { ...screenfull };
  const fake = { isEnabled: true, isFullscreen: false, on: vi.fn(), off: vi.fn(), request: vi.fn(), exit: vi.fn() };
  let enable: MockInstance<NoSleep['enable']>;
  let disable: MockInstance<NoSleep['disable']>;

  /** What the browser does: it changes the screen, then tells it. */
  const browserSetsFullscreen = (value: boolean) => {
    Object.assign(screenfull, { isFullscreen: value });
    fake.on.mock.calls.forEach(([, listener]) => listener());
  };
  const create = ({ supported = true, installed = false } = {}) => {
    Object.assign(screenfull, { isEnabled: supported });
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: installed } as MediaQueryList);
    return TestBed.inject(ScreenService);
  };

  beforeEach(() => {
    testWindow.__KIP_TEST__ = false; // in the other tests, the service does nothing by itself
    vi.clearAllMocks();
    Object.assign(screenfull, fake);
    enable = vi.spyOn(NoSleepLibrary.prototype, 'enable').mockImplementation(() => undefined);
    disable = vi.spyOn(NoSleepLibrary.prototype, 'disable').mockImplementation(() => undefined);
    fake.request.mockImplementation(async () => browserSetsFullscreen(await true));
    fake.exit.mockImplementation(async () => browserSetsFullscreen(await false));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    testWindow.__KIP_TEST__ = flag;
    vi.restoreAllMocks();
    Object.keys(fake).forEach(key => Reflect.deleteProperty(screenfull, key));
    Object.assign(screenfull, original);
  });

  it('keeps the screen awake while KIP is fullscreen', async () => {
    const service = create();

    service.toggleFullScreen();
    await vi.waitFor(() => expect(screenfull.isFullscreen).toBe(true));
    expect(service.fullscreenStatus()).toBe(true);
    expect(screenfull.request).toHaveBeenCalledTimes(1);
    expect(enable).toHaveBeenCalledTimes(1);
    expect(disable).not.toHaveBeenCalled();

    service.toggleFullScreen();
    await vi.waitFor(() => expect(screenfull.isFullscreen).toBe(false));
    expect(service.fullscreenStatus()).toBe(false);
    expect(screenfull.exit).toHaveBeenCalledTimes(1);
    expect(disable).toHaveBeenCalledTimes(1);
  });

  it('follows the browser when the user leaves fullscreen without KIP', () => {
    const service = create();
    browserSetsFullscreen(true);
    expect(service.fullscreenStatus()).toBe(true);

    browserSetsFullscreen(false);
    expect(service.fullscreenStatus()).toBe(false);
  });

  it('lets the screen sleep again when the user leaves fullscreen without KIP', async () => {
    create().toggleFullScreen();
    await vi.waitFor(() => expect(screenfull.isFullscreen).toBe(true));

    browserSetsFullscreen(false);
    expect(disable).toHaveBeenCalledTimes(1);
  });

  it.each([['before', true], ['after', false]])('keeps no wake lock once fullscreen is left, when the browser gave it %s the change', async (_, isFast) => {
    // As the no-sleep library does: it asks for another lock when fullscreen changes, and forgets the one it had.
    let held = 0;
    let hasLock = false;
    const take = () => { held++; hasLock = true; };
    enable.mockImplementation(function (this: { enabled: boolean }) {
      const give = () => { take(); this.enabled = true; };
      if (isFast) queueMicrotask(give); else setTimeout(give, 10); // never at once
    });
    disable.mockImplementation(function (this: { enabled: boolean }) {
      if (hasLock) held--;
      hasLock = this.enabled = false;
    });
    fake.request.mockImplementation(() => setTimeout(() => browserSetsFullscreen(true), 5));
    const service = create();
    fake.on('change', () => { if (hasLock) (enable.mock.contexts.at(-1) as NoSleep).enable(); });

    service.toggleFullScreen();
    await vi.waitFor(() => expect(screenfull.isFullscreen && hasLock).toBe(true));
    service.toggleFullScreen();
    await vi.waitFor(() => expect(screenfull.isFullscreen).toBe(false));

    expect(held).toBe(0);
  });

  it('says when the browser has no fullscreen, and does not ask for it', () => {
    const service = create({ supported: false });
    expect(service.fullscreenSupported()).toBe(false);

    service.toggleFullScreen();
    expect(screenfull.request).not.toHaveBeenCalled();
  });

  it('keeps the screen awake from the start when KIP is installed as an app', () => {
    create({ installed: true });
    expect(enable).toHaveBeenCalledTimes(1);
  });

  it('lets the screen sleep again when it goes', () => {
    create({ installed: true });
    TestBed.resetTestingModule();
    expect(disable).toHaveBeenCalledTimes(1);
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

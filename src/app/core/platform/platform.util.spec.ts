import { describe, expect, it, vi } from 'vitest';
import { browserName, displayChanges, fillsScreen, isEmbeddedInIframe, isOpenedAsApp, isTouchDevice, osName } from './platform.util';

const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

describe('platform.util', () => {
  it.each([
    [`Mozilla/5.0 (Windows NT 10.0) ${CHROME} Edg/141.0.0.0`, 'Win32', 0, 'Edge 141', 'Windows'],
    [`Mozilla/5.0 (Windows NT 10.0) ${CHROME} OPR/120.0.0.0`, 'Win32', 0, 'Opera 120', 'Windows'],
    [`Mozilla/5.0 (Linux; Android 15) ${CHROME}`, 'Linux armv8l', 5, 'Chrome 140', 'Android'],
    ['Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/139.0.0.0 Chrome/139.0.0.0 Safari/537.36', 'Linux aarch64', 0, 'Chromium 139', 'Raspberry Pi'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0', 'Linux x86_64', 0, 'Firefox 143', 'Linux'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15', 'MacIntel', 0, 'Safari 18', 'macOS'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15', 'MacIntel', 5, 'Safari 18', 'iOS']
  ])('%s', (userAgent, platform, maxTouchPoints, browser, os) => {
    expect(browserName({ userAgent, platform, maxTouchPoints })).toBe(browser);
    expect(osName({ userAgent, platform, maxTouchPoints })).toBe(os);
  });
});

/** How KIP shows: without the browser's bars (an app, a kiosk, F11), or in a browser. */
describe('display mode', () => {
  const win = (displayMode: string, { standalone, fullscreenElement = null, page = [1280, 800], top = 0, userAgent = '' }: { standalone?: boolean; fullscreenElement?: Element | null; page?: [number, number]; top?: number; userAgent?: string } = {}) => ({
    innerWidth: page[0], innerHeight: page[1], outerWidth: 1280, outerHeight: 800, screenY: top, screen: { availHeight: 800, availTop: 34 },
    matchMedia: (query: string) => ({ matches: query === `(display-mode: ${displayMode})` }) as MediaQueryList,
    navigator: { standalone, userAgent } as unknown as Navigator,
    document: { fullscreenElement }
  });

  it.each([
    ['from the Home Screen of an iPhone or iPad, which keeps its status bar', win('fullscreen', { standalone: true }), true, false],
    ['a kiosk, F11, or an app installed on Android', win('fullscreen'), true, true],
    ['a kiosk, zoomed in', win('fullscreen', { page: [853, 533] }), true, true],
    ['a fullscreen window that keeps its tabs, as on a Mac', win('fullscreen', { page: [1280, 713] }), false, false],
    ['the same in Chrome, whose window starts below its tabs', win('fullscreen', { top: 122 }), false, false],
    ['a fullscreen window without tabs, under the notch of a Mac', win('fullscreen', { top: 34 }), true, true],
    ['an app installed on Android, its keyboard open', win('fullscreen', { page: [1280, 400], userAgent: 'Mozilla/5.0 (Linux; Android 15)' }), true, true],
    ['the same as on a Mac, zoomed out', win('fullscreen', { page: [1600, 891] }), false, false],
    ['the same, with its tabs on the side', win('fullscreen', { page: [1040, 800] }), false, false],
    ['an app in its window', win('standalone'), true, false],
    ['an app in its window, with a small bar', win('minimal-ui'), true, false],
    ['a browser that KIP made fullscreen', win('fullscreen', { fullscreenElement: document.body }), false, false],
    ['Safari on iOS', win('browser', { standalone: false }), false, false],
    ['a browser', win('browser'), false, false]
  ])('%s', (_, testWin, asApp, fills) => {
    expect([isOpenedAsApp(testWin), fillsScreen(testWin)]).toEqual([asApp, fills]);
  });

  it('tells its changes, and those of the page\'s size, until stopped', () => {
    const queries: EventTarget[] = [];
    const page = Object.assign(new EventTarget(), { matchMedia: () => queries[queries.push(new EventTarget()) - 1] });
    const listener = vi.fn();
    const subscription = displayChanges(page as unknown as Window).subscribe(listener);
    const change = () => {
      queries.forEach(query => query.dispatchEvent(new Event('change')));
      page.dispatchEvent(new Event('resize'));
    };
    change();
    expect(queries).toHaveLength(3);
    expect(listener).toHaveBeenCalledTimes(4);

    subscription.unsubscribe();
    change();
    expect(listener).toHaveBeenCalledTimes(4);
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

describe('isTouchDevice', () => {
  it.each([
    ['a phone or a tablet', 'none', 'coarse', true],
    ['a computer with a mouse', 'hover', 'fine', false],
    ['a display with neither touch nor mouse', 'none', 'none', false]
  ])('%s', (_, hover, pointer, expected) => {
    const matchMedia = (query: string) => ({ matches: query === `(hover: ${hover}) and (pointer: ${pointer})` }) as MediaQueryList;
    expect(isTouchDevice({ matchMedia })).toBe(expected);
  });
});

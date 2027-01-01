import packageInfo from '../../../../package.json';

/*
 * What KIP runs on, and how it was opened: the one place that reads it from the browser. What the browser allows (sounds,
 * the screen kept on) is not here: it depends on the user's settings, so the service that needs it tries it.
 */

/** The version of KIP that runs. */
export const KIP_VERSION: string = packageInfo.version;

/** What a browser says of itself: `navigator`. */
export type TPlatformInfo = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>;

/** The most specific first: Edge and Opera also name Chrome, and Chrome also names Safari. */
const BROWSERS: readonly [name: string, version: RegExp][] = [
  ['Edge', /Edg(?:A|iOS)?\/(\d+)/],
  ['Opera', /(?:Opera|OPR)\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chromium', /Chromium\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+).*Safari/]
];

/**
 * The browser and its major version, for the user to read.
 *
 * @param info What the browser says of itself.
 * @returns Such as `Chrome 140`; `Unknown` for another browser.
 * @example const browser = browserName(navigator);
 */
export function browserName({ userAgent }: TPlatformInfo): string {
  for (const [name, version] of BROWSERS) {
    const match = version.exec(userAgent);
    if (match) return `${name} ${match[1]}`;
  }
  return 'Unknown';
}

const isAndroid = ({ userAgent }: Pick<Navigator, 'userAgent'>): boolean => /Android/.test(userAgent);

/**
 * The operating system, for the user to read.
 *
 * @param info What the browser says of itself.
 * @returns Such as `macOS`. A Linux on an ARM processor is taken for a Raspberry Pi.
 * @example const system = osName(navigator);
 */
export function osName({ userAgent, platform, maxTouchPoints }: TPlatformInfo): string {
  if (isAndroid({ userAgent })) return 'Android';
  // An iPad says it is a Mac; no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (platform.startsWith('Mac') && maxTouchPoints > 1)) return 'iOS';
  if (platform.startsWith('Mac')) return 'macOS';
  if (platform.startsWith('Win')) return 'Windows';
  if (!platform.includes('Linux')) return 'Unknown OS';
  return /ARM|aarch64|Raspberry/.test(userAgent) || /armv[78]l/.test(platform) ? 'Raspberry Pi' : 'Linux';
}

/** The display modes of a page without the browser's bars. */
const APP_DISPLAY_MODES = ['fullscreen', 'standalone', 'minimal-ui'] as const;

/** What of the window tells how KIP shows. */
type TDisplayWindow = Pick<Window, 'matchMedia' | 'navigator' | 'innerWidth' | 'innerHeight' | 'outerWidth' | 'outerHeight' | 'screenY'>
  & { document: Pick<Document, 'fullscreenElement'>; screen: Pick<Screen, 'availHeight'> & { availTop?: number } };

/** How far apart, in pixels, two edges may be and still be at the same place: the browser rounds them. */
const SAME_PLACE_PX = 8;

const matchesDisplayMode = (win: Pick<Window, 'matchMedia'>, mode: string): boolean =>
  win.matchMedia(`(display-mode: ${mode})`).matches;

/** Safari on iOS: the page was opened from the Home Screen. */
const isIosHomeScreenApp = (win: Pick<Window, 'navigator'>): boolean =>
  (win.navigator as { standalone?: boolean }).standalone === true;

/**
 * Whether KIP runs inside an iframe (Signal K app-dock, Freeboard…). The page around it then owns fullscreen and the
 * screen (#1062).
 *
 * @example if (isEmbeddedInIframe()) hideFullscreenButton();
 */
export function isEmbeddedInIframe(win: { self: unknown; top: unknown } = window): boolean {
  try {
    return win.self !== win.top;
  } catch {
    return true; // the page around KIP is of another origin
  }
}

/**
 * Whether a fullscreen window shows neither tabs nor address bar. The page then takes the whole window: their proportions
 * are compared, as the zoom changes the page's size. And the window starts at the top of the screen: Chrome on a Mac
 * leaves its bars out of the window, above it. On Android, a fullscreen app never has bars, but its keyboard shrinks the page.
 */
function hasNoBrowserBars({ navigator, innerWidth, innerHeight, outerWidth, outerHeight, screenY, screen }: TDisplayWindow): boolean {
  if (isAndroid(navigator)) return true;
  return Math.abs(innerHeight * outerWidth - outerHeight * innerWidth) <= SAME_PLACE_PX * innerWidth
    && screenY <= (screen.availTop ?? 0) + SAME_PLACE_PX;
}

/**
 * Whether the browser fills the screen with KIP without KIP asking for it: a kiosk, an app installed on Android, or F11.
 * A fullscreen window that keeps its tabs, as on a Mac, does not count, though the browser says `fullscreen` for it too.
 * Nor does an iPad app from the Home Screen: it keeps the status bar.
 *
 * @example if (fillsScreen()) hideFullscreenButton();
 */
export function fillsScreen(win: TDisplayWindow = window): boolean {
  // A page made fullscreen by KIP matches `fullscreen` too.
  return !isIosHomeScreenApp(win) && !win.document.fullscreenElement && matchesDisplayMode(win, 'fullscreen') && hasNoBrowserBars(win);
}

/**
 * Whether KIP shows without the browser's bars, and not because it asked for fullscreen: installed as an app (Add to Home
 * Screen, Install app), or `fillsScreen()`. It can change: see `onDisplayChange()`.
 *
 * @example const keepScreenOn = isOpenedAsApp();
 */
export function isOpenedAsApp(win: TDisplayWindow = window): boolean {
  return isIosHomeScreenApp(win) || fillsScreen(win)
    || matchesDisplayMode(win, 'standalone') || matchesDisplayMode(win, 'minimal-ui');
}

/**
 * Tells when how KIP shows may have changed: the display mode, or the size of the page, when the browser shows or hides its
 * bars. Chromium in kiosk mode can say `browser` while the page loads, and `fullscreen` only after.
 *
 * @param listener Called after each change.
 * @returns Stops listening.
 * @example destroyRef.onDestroy(onDisplayChange(() => this.filled.set(fillsScreen())));
 */
export function onDisplayChange(
  listener: () => void,
  win: Pick<Window, 'matchMedia' | 'addEventListener' | 'removeEventListener'> = window
): () => void {
  const queries = APP_DISPLAY_MODES.map(mode => win.matchMedia(`(display-mode: ${mode})`));
  queries.forEach(query => query.addEventListener('change', listener));
  win.addEventListener('resize', listener);
  return () => {
    queries.forEach(query => query.removeEventListener('change', listener));
    win.removeEventListener('resize', listener);
  };
}

/**
 * Whether the device is used with a finger first: a phone, a tablet or a touch screen, without a mouse. A display with
 * neither touch nor mouse is not one.
 *
 * @example const verb = isTouchDevice() ? 'Tap' : 'Click';
 */
export function isTouchDevice(win: Pick<Window, 'matchMedia'> = window): boolean {
  return win.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

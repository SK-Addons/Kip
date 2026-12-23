import packageInfo from '../../../../package.json';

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

/**
 * The operating system, for the user to read.
 *
 * @param info What the browser says of itself.
 * @returns Such as `macOS`. A Linux on an ARM processor is taken for a Raspberry Pi.
 * @example const system = osName(navigator);
 */
export function osName({ userAgent, platform, maxTouchPoints }: TPlatformInfo): string {
  if (/Android/.test(userAgent)) return 'Android';
  // An iPad says it is a Mac; no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (platform.startsWith('Mac') && maxTouchPoints > 1)) return 'iOS';
  if (platform.startsWith('Mac')) return 'macOS';
  if (platform.startsWith('Win')) return 'Windows';
  if (!platform.includes('Linux')) return 'Unknown OS';
  return /ARM|aarch64|Raspberry/.test(userAgent) || /armv[78]l/.test(platform) ? 'Raspberry Pi' : 'Linux';
}

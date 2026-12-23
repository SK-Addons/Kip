import { describe, expect, it } from 'vitest';
import { browserName, osName } from './platform.util';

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

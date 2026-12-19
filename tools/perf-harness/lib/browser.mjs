/*
 * Browser launch for the measurement runners.
 *
 * Default: Playwright's own Chromium (Chrome for Testing), installed once with
 * `npx playwright-core install chromium`. It has no auto-updater: an installed
 * Google Chrome with a pending update can quit in the middle of a run.
 * CHROME_BIN points the harness at another Chrome or Chromium binary; --remote runs the
 * browser on another machine (lib/remote.mjs).
 */
import { chromium } from 'playwright-core';
import { access } from 'node:fs/promises';

async function exists(p) { try { await access(p); return true; } catch { return false; } }

/**
 * Launch the browser used for measurement.
 * @param {{ headed?: boolean, remote?: { cdpUrl: string } | null }} [options] `remote`: a browser
 *   started on another machine by lib/remote.mjs, connected to over its DevTools port
 * @returns {Promise<import('playwright-core').Browser>}
 */
export async function launchBrowser({ headed = false, remote = null } = {}) {
  if (remote) return chromium.connectOverCDP(remote.cdpUrl);
  const args = ['--enable-precise-memory-info', '--js-flags=--expose-gc'];
  const custom = process.env.CHROME_BIN;
  if (custom) return chromium.launch({ executablePath: custom, headless: !headed, args });
  const bundled = chromium.executablePath();
  if (!(await exists(bundled))) {
    throw new Error('Playwright Chromium is not installed. Run "npx playwright-core install chromium" in tools/perf-harness, or set CHROME_BIN.');
  }
  // channel 'chromium' = the full browser in new headless mode, not the headless shell.
  return chromium.launch({ channel: 'chromium', headless: !headed, args });
}

/**
 * Closes the browser at the end of a run, failed or not. Gives up after `timeoutMs`: a browser
 * that crashed can leave `close()` waiting forever, which would keep the process alive.
 * @param {import('playwright-core').Browser | null} browser
 * @param {number} [timeoutMs]
 * @returns {Promise<void>}
 */
export async function closeBrowser(browser, timeoutMs = 10000) {
  if (!browser) return;
  let timer;
  const gaveUp = new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); });
  await Promise.race([browser.close().catch(() => {}), gaveUp]);
  clearTimeout(timer);
}

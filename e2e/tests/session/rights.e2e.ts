import { expect, test, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { openKip, opensDashboard, signIn } from '../../support/kip';

// What KIP sends follows the session's rights (D16): it skips what the rights forbid instead of getting
// a refusal from the server.

const RECONCILE = '/plugins/kip/series/reconcile';

/**
 * Signs in at startup, then records what KIP sends and what the server refuses, from a reload until KIP is
 * idle.
 */
async function signInAndWatch(page: Page, username: string): Promise<{ reconcile: number[]; refused: string[] }> {
  const reconcile: number[] = [];
  const refused: string[] = [];
  await openKip(page);
  await opensDashboard(page, () => signIn(page, username));
  page.on('response', response => {
    // KIP's own requests only: an embedded app (Freeboard-SK in the chart plotter) makes its own.
    if (response.request().frame() !== page.mainFrame()) return;
    const url = new URL(response.url());
    if (url.pathname === RECONCILE) reconcile.push(response.status());
    if (response.status() === 401 || response.status() === 403) refused.push(`${response.status()} ${response.request().method()} ${url.pathname}`);
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  return { reconcile, refused };
}

test('D16 C3 a read-only user: KIP records no history series and gets no refusal', async ({ page }) => {
  const { reconcile, refused } = await signInAndWatch(page, bench.users.readOnly);

  expect(reconcile).toEqual([]);
  expect(refused).toEqual([]);
});

test('D16 C2 a Read/Write user: KIP records its history series, and gets no refusal', async ({ page }) => {
  const { reconcile, refused } = await signInAndWatch(page, bench.users.readWrite);

  expect(reconcile.length).toBeGreaterThan(0);
  expect(reconcile.every(status => status === 200)).toBe(true);
  expect(refused).toEqual([]);
});

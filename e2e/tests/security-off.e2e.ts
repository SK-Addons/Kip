import { expect, test } from '@playwright/test';
import { bench } from '../support/bench';
import { changeSpeedUnit, openKip, sessionBlock, speedUnit } from '../support/kip';

// The server's security is off (M1): no sign-in, everyone has full access, and the configuration stays in
// each browser.
test.use({ baseURL: bench.servers.securityOff });

test('U-A1 C1 C8 first start: KIP starts at once, with full access and nothing to sign in to', async ({ page }) => {
  await openKip(page);

  // No sign-in dialog: a dashboard shows.
  await page.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText('Connected, server security is off');
  await expect(session.locator('mat-chip')).toHaveText('Full access');
  // Not even device access: there is nothing to sign in to.
  await expect(session.locator('[data-action]')).toHaveCount(0);
});

test('C1 D10 the configuration stays in this browser, not on the server', async ({ page, browser }) => {
  const serverSaves: string[] = [];
  page.on('request', request => {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/signalk/v1/applicationData')) {
      serverSaves.push(`${request.method()} ${request.url()}`);
    }
  });
  await openKip(page);
  await page.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/);

  const { before, chosen } = await changeSpeedUnit(page);
  await expect(page.locator('.mat-mdc-snack-bar-container')).toContainText('saved');
  await page.reload();
  await expect(await speedUnit(page)).toHaveText(chosen);
  expect(serverSaves).toEqual([]);

  // Another browser has its own configuration.
  const other = await (await browser.newContext({ baseURL: bench.servers.securityOff })).newPage();
  await openKip(other);
  await other.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/);
  await expect(await speedUnit(other)).toHaveText(before);
  await other.context().close();
});

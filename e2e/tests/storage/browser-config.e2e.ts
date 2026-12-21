import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import { changeSpeedUnit, openKip, speedUnit } from '../../support/kip';

// The server's security is off (M1): the configuration stays in each browser.
test.use({ baseURL: bench.servers.securityOff });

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

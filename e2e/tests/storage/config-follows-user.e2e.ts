import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import { changeSpeedUnit, openKip, opensDashboard, signIn, speedUnit } from '../../support/kip';

// A signed-in user's configuration is on the server, so it follows the user to each device. The bench
// refuses anonymous read (M2−). The account crew is kept for tests that change a user's configuration.

test('U-A3 same user on two devices: a change saved on one shows on the other after a reload', async ({ page, browser }) => {
  const phone = await (await browser.newContext()).newPage();
  for (const device of [page, phone]) {
    await openKip(device);
    await opensDashboard(device, () => signIn(device, bench.users.crew));
  }

  // Settings are saved as a JSON Patch, which applicationData takes by POST.
  const saved = page.waitForResponse(response =>
    response.request().method() === 'POST' && response.url().includes('/applicationData/'));
  const { chosen } = await changeSpeedUnit(page);
  expect((await saved).ok()).toBe(true);

  await phone.reload();
  await expect(await speedUnit(phone)).toHaveText(chosen);
  await phone.context().close();
});

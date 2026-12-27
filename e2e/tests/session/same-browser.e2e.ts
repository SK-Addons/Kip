import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import {
  action, countLoads, E2E_DEVICE_NAME, openKip, opensDashboard, requestDeviceAccessAtStartup, returnToKip, returnToKipUntil, sessionBlock, signIn, signInInAnotherTab
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// Someone signs in to Signal K in another tab of the same browser (the Admin UI): the server's session
// cookie is shared with KIP's tab. KIP sees it when its tab comes back. The bench refuses anonymous
// read and accepts device access requests (M2−).

test('L-D1 U-C3 another user signs in to the Admin UI in the same browser: KIP goes on as that user, on its page', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);

  const loads = countLoads(page);
  await signInInAnotherTab(page, bench.users.readOnly);

  await returnToKipUntil(page, () => expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readOnly}`, { timeout: 3_000 }));
  await expect(session.locator('mat-chip')).toHaveText('Read only');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(loads()).toBe(0);
});

test('L-D1 a user signs in to the Admin UI while the startup sign-in waits: KIP opens as that user', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await sessionBlock(page);
  await action(page, 'sign-out').click();
  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });

  await signInInAnotherTab(page, bench.users.readOnly);
  await returnToKipUntil(page, () => expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 3_000 }));

  await opensDashboard(page, async () => undefined);
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.users.readOnly}`);
});

test('D11 U-C3 a user signs in to the Admin UI in the same browser: a device display stays the device', async ({ page }) => {
  const admin = await SignalKAdmin.signIn();
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await admin.dispose();
  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);

  await signInInAnotherTab(page, bench.users.readWrite);

  // KIP checks its session when its tab comes back; with the device token, the server answers for the device.
  await expect(async () => {
    const check = page.waitForResponse(answer => answer.url().endsWith('/skServer/loginStatus'), { timeout: 3_000 });
    await returnToKip(page);
    expect((await (await check).json() as { username?: string }).username).toBe(clientId);
  }).toPass({ timeout: 30_000 });
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);

  await page.reload();
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  // The user stays signed in for the Admin UI of this browser.
  const status = await (await page.context().request.get('/skServer/loginStatus')).json() as { username?: string };
  expect(status.username).toBe(bench.users.readWrite);
});

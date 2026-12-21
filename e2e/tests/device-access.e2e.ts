import { expect, test } from '@playwright/test';
import { action, kipUUID, openKip, restartsKip, sessionBlock } from '../support/kip';
import { SignalKAdmin } from '../support/signalk-admin';

// The bench refuses anonymous read and accepts device access requests (M2−). Each test has a new
// browser context, so a new kipUUID and its own request.

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => { await admin.dispose(); });

/** From the startup sign-in dialog: Request device access, then Send request. */
async function requestAtStartup(page: import('@playwright/test').Page): Promise<string> {
  await openKip(page);
  await action(page, 'request-device').click();
  await action(page, 'send-request').click();
  return kipUUID(page);
}

test('D12 U-A4 C6 device access approved at startup: KIP runs as the device', async ({ page }) => {
  const clientId = await requestAtStartup(page);

  await restartsKip(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${clientId}`);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');
  await expect(action(page, 'remove-device-access')).toBeVisible();
});

test('D12 E7 device access denied at startup: KIP says so, then offers the choice again', async ({ page }) => {
  const clientId = await requestAtStartup(page);

  await admin.answerAccessRequest(clientId, 'denied');

  await expect(page.getByRole('dialog')).toContainText('Device access denied');
  await action(page, 'primary').click();
  await expect(action(page, 'request-device')).toBeVisible();
});

test('U-A5 the device stays a device after a reload', async ({ page }) => {
  const clientId = await requestAtStartup(page);
  await restartsKip(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Device access: ${clientId}`);

  await page.reload();

  await expect(page.locator('section[aria-label="Session"] h3')).toHaveText(`Device access: ${clientId}`);
});

import { expect, test, type Page } from '@playwright/test';
import {
  changeSpeedUnit, requestDeviceAccessAtStartup, restartsKip, sessionBlock, signInAsNewUser, speedUnit
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The administrator lowers a user's or a device's rights while KIP runs (D9): the server refuses the next
// save. Each test uses its own user or device. The bench refuses anonymous read (M2−).

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => { await admin.dispose(); });

/**
 * A save the server refuses: KIP says so, and after a reload the configuration on the server is unchanged.
 * What KIP does with the change until then is the configuration's choice, not tested here.
 */
async function expectSaveRefused(page: Page): Promise<void> {
  const { before } = await changeSpeedUnit(page);
  // "Configuration saved" shows first: the refusal comes with the server's answer.
  await expect(page.locator('.mat-mdc-snack-bar-container', { hasText: /no longer lets you save|cannot save/ })).toBeVisible();

  await page.reload();
  await expect(await speedUnit(page)).toHaveText(before);
}

test('D9 rights lowered while KIP runs: the server refuses the next save, and KIP says so', async ({ page }) => {
  const username = `e2e-rights-d9-${Date.now()}`;
  await signInAsNewUser(page, admin, username);

  await admin.setUserPermissions(username, 'readonly');

  await expectSaveRefused(page);
  await expect((await sessionBlock(page)).locator('mat-chip')).toHaveText('Read only');
  await admin.deleteUser(username);
});

test('D9 a device lowered to read-only while KIP runs: the server refuses the next save, and KIP says so', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await restartsKip(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  await admin.setDevicePermissions(clientId, 'readonly');

  await expectSaveRefused(page);
  await expect((await sessionBlock(page)).locator('mat-chip')).toHaveText('Read only');
});

import { expect, test, type Page } from '@playwright/test';
import {
  changeSpeedUnit, openKip, requestDeviceAccessAtStartup, restartsKip, returnToKip, sessionBlock, signIn, speedUnit
} from '../support/kip';
import { SignalKAdmin } from '../support/signalk-admin';

// The administrator lowers a user's or a device's rights in the Admin UI while KIP runs (E5, D9). Each
// test uses its own user or device, so the bench's accounts keep their rights for the other tests. The
// bench refuses anonymous read and accepts device access requests (M2−).

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => { await admin.dispose(); });

/** Adds a Read/Write user of this test's own, then signs in with it at startup. */
async function signInAsNewUser(page: Page, username: string): Promise<void> {
  await admin.addUser(username, 'readwrite');
  await openKip(page);
  await restartsKip(page, () => signIn(page, username));
}

/**
 * A save the server refuses: KIP says so, and after a reload the configuration on the server is unchanged.
 * What KIP does with the change until then belongs to the configuration, not to the session.
 */
async function expectSaveRefused(page: Page): Promise<void> {
  const { before } = await changeSpeedUnit(page);
  // "Configuration saved" shows first: the refusal comes with the server's answer.
  await expect(page.locator('.mat-mdc-snack-bar-container', { hasText: /no longer lets you save|cannot save/ })).toBeVisible();

  await page.reload();
  await expect(await speedUnit(page)).toHaveText(before);
}

test('E5 rights lowered while KIP runs: the next session check shows the new level', async ({ page }) => {
  const username = `e2e-rights-e5-${Date.now()}`;
  await signInAsNewUser(page, username);
  const session = await sessionBlock(page);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');

  await admin.setUserPermissions(username, 'readonly');

  // A check answered a moment ago serves the next one: come back to the tab until KIP checks again.
  await expect(async () => {
    await returnToKip(page);
    await expect(session.locator('mat-chip')).toHaveText('Read only', { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expectSaveRefused(page);
  await admin.deleteUser(username);
});

test('D9 rights lowered while KIP runs: the server refuses the next save, and KIP says so', async ({ page }) => {
  const username = `e2e-rights-d9-${Date.now()}`;
  await signInAsNewUser(page, username);

  await admin.setUserPermissions(username, 'readonly');

  await expectSaveRefused(page);
  await expect((await sessionBlock(page)).locator('mat-chip')).toHaveText('Read only');
  await admin.deleteUser(username);
});

test('D9 E5 a device lowered to read-only while KIP runs: the server refuses the next save, and KIP says so', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await restartsKip(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  await admin.setDevicePermissions(clientId, 'readonly');

  await expectSaveRefused(page);
  await expect((await sessionBlock(page)).locator('mat-chip')).toHaveText('Read only');
});

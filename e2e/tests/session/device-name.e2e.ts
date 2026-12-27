import { expect, test, type Page } from '@playwright/test';
import {
  action, E2E_DEVICE_NAME, opensDashboard, requestDeviceAccessAtStartup, sessionBlock, shownSessionBlock
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The name of a device (D20) and its rename through a new device access request (U-A6), on the bench that
// refuses anonymous read and accepts device access requests (M2−). Each test has a new browser context, so a
// new kipUUID and its own requests.

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => { await admin.dispose(); });

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name of this device' });

/** A device approved at startup with Read/Write, on Options › Connection. Returns its id. */
async function approvedDevice(page: Page): Promise<string> {
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  return clientId;
}

/** Types a new name in This device, leaves the field with Enter, then answers the Rename this device dialog. */
async function rename(page: Page, newName: string, answer: 'send-request' | 'cancel'): Promise<void> {
  await nameField(page).fill(newName);
  await nameField(page).press('Enter');
  await expect(page.getByRole('dialog')).toContainText(`To call it "${newName}", KIP sends a new request`);
  await action(page, answer).click();
}

test('D20 U-A4 the request carries the name of this device, and Security › Devices keeps it', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await admin.waitForAccessRequest(clientId);
  expect(await admin.accessRequestDescription(clientId)).toBe(`KIP Device - ${E2E_DEVICE_NAME}`);

  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  expect(await admin.deviceDescription(clientId)).toBe(`KIP Device - ${E2E_DEVICE_NAME}`);
  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  await expect(session.locator('.session-id')).toHaveText(`ID ${clientId}`);
  await expect(nameField(page)).toHaveValue(E2E_DEVICE_NAME);
});

test('U-A6 a new name is a new request: the device waits under its old name, then takes the new one and the level granted', async ({ page }) => {
  const clientId = await approvedDevice(page);

  await rename(page, 'Helm', 'send-request');

  const session = shownSessionBlock(page);
  await expect(session).toContainText('The new name "Helm" waits for approval');
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  await expect(action(page, 'cancel-request')).toHaveCount(0);
  await expect(action(page, 'remove-device-access')).toBeVisible();
  await expect(nameField(page)).toHaveValue('Helm');
  await expect(nameField(page)).toBeDisabled();
  await admin.waitForAccessRequest(clientId);
  expect(await admin.accessRequestDescription(clientId)).toBe('KIP Device - Helm');

  await admin.answerAccessRequest(clientId, 'approved', 'readonly');

  await expect(session.locator('h3')).toHaveText('Device access: Helm', { timeout: 30_000 });
  await expect(session.locator('mat-chip')).toHaveText('Read only');
  await expect(nameField(page)).toBeEnabled();
  expect(await admin.deviceDescription(clientId)).toBe('KIP Device - Helm');
});

test('U-A6 Cancel in the Rename this device dialog keeps the old name and sends nothing', async ({ page }) => {
  const clientId = await approvedDevice(page);

  await rename(page, 'Helm', 'cancel');

  await expect(nameField(page)).toHaveValue(E2E_DEVICE_NAME);
  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  expect(await admin.accessRequestDescription(clientId)).toBeUndefined();
});

test('U-A6 a new name denied: the device keeps its name and its access, and KIP says why', async ({ page }) => {
  const clientId = await approvedDevice(page);
  await rename(page, 'Helm', 'send-request');

  await admin.answerAccessRequest(clientId, 'denied');

  await expect(page.getByText('The server administrator denied the new name.')).toBeVisible({ timeout: 30_000 });
  const session = shownSessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');
  await expect(nameField(page)).toHaveValue(E2E_DEVICE_NAME);
  expect(await admin.deviceDescription(clientId)).toBe(`KIP Device - ${E2E_DEVICE_NAME}`);
});

test('U-A6 a reload follows the new name again, until it is approved', async ({ page }) => {
  const clientId = await approvedDevice(page);
  await rename(page, 'Helm', 'send-request');
  await expect(shownSessionBlock(page)).toContainText('The new name "Helm" waits for approval');

  await page.reload();

  const session = shownSessionBlock(page);
  await expect(session).toContainText('The new name "Helm" waits for approval', { timeout: 30_000 });
  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');
  await expect(session.locator('h3')).toHaveText('Device access: Helm', { timeout: 30_000 });
});

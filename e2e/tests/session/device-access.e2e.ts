import { expect, test } from '@playwright/test';
import { bench, restartSignalK } from '../../support/bench';
import {
  action, E2E_DEVICE_NAME, kipUUID, opensDashboard, requestDeviceAccessAtStartup, sessionBlock, shownSessionBlock, signIn
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The bench refuses anonymous read and accepts device access requests (M2−). Each test has a new
// browser context, so a new kipUUID and its own request.

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => { await admin.dispose(); });

test('D12 U-A4 C6 D20 device access approved at startup: KIP runs as the device, shown by its name and its id', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);

  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
  await expect(session.locator('.session-id')).toHaveText(`ID ${clientId}`);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');
  await expect(action(page, 'remove-device-access')).toBeVisible();
});

test('D12 E7 device access denied at startup: KIP says so, then offers the choice again', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);

  await admin.answerAccessRequest(clientId, 'denied');

  await expect(page.getByRole('dialog')).toContainText('Device access denied');
  await action(page, 'primary').click();
  await expect(action(page, 'request-device')).toBeVisible();
});

test('U-A5 the device stays a device after a reload', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);

  await page.reload();

  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
});

test('L-C2 U-A5 Remove device access: KIP goes back to the startup sign-in, then the first dashboard', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await sessionBlock(page);

  await action(page, 'remove-device-access').click();

  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.sign-in-notice')).toHaveCount(0); // the user asked for it
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
});

test('D17 a device keeps its id: Reset connection is greyed until device access is removed', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await sessionBlock(page);

  await page.getByRole('tab', { name: 'Configurations' }).click();

  await expect(action(page, 'reset-connection')).toBeDisabled();
  expect(await kipUUID(page)).toBe(clientId);
});

test('E6 a revoked device: at the next start KIP drops its token and shows the sign-in dialog', async ({ page }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  await admin.revokeDevice(clientId);
  await page.reload();

  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => localStorage.getItem('authorization_token'))).toBeNull();
});

test('E6 a device revoked while KIP runs: the server cuts it off, and the sign-in dialog says why', async ({ page }) => {
  // Signal K re-checks a socket's token at most once a minute, when it sends data: the bench's data does it.
  test.setTimeout(150_000);
  const clientId = await requestDeviceAccessAtStartup(page);
  await opensDashboard(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  await admin.revokeDevice(clientId);

  await expect(page.locator('.sign-in-notice')).toBeVisible({ timeout: 120_000 });
  await expect(action(page, 'request-device')).toBeVisible();
});

test('E8 the connection drops while the request waits: KIP keeps waiting on the same request', async ({ page, context }) => {
  const clientId = await requestDeviceAccessAtStartup(page);
  await admin.waitForAccessRequest(clientId);

  await context.setOffline(true);
  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');
  await page.waitForEvent('requestfailed', request => request.url().includes('/signalk/v1/requests/'));
  await expect(page.getByRole('dialog')).toContainText('Waiting for approval');

  await opensDashboard(page, () => context.setOffline(false));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`);
});

test('E8 a server restart forgets the request: KIP says the request failed', async ({ page }) => {
  await admin.waitForAccessRequest(await requestDeviceAccessAtStartup(page));

  restartSignalK();

  await expect(page.getByRole('dialog')).toContainText('Device access request failed', { timeout: 30_000 });
  await action(page, 'primary').click();
  await expect(action(page, 'request-device')).toBeVisible();
});

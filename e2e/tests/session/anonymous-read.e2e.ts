import { expect, test, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import {
  action, countLoads, deviceAccessNameField, E2E_DEVICE_NAME, kipUUID, openKip, opensDashboard, sendDeviceAccessRequest, sessionBlock, shell, shownSessionBlock, signIn
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The server with anonymous read (M2+): at the first start the sign-in dialog offers Continue without
// signing in; KIP then runs read-only, and device access is requested from the Sign-in section.
test.use({ baseURL: bench.servers.anonymousRead });

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(bench.servers.anonymousRead); });
test.afterEach(async () => { await admin.dispose(); });

/** First start: Continue without signing in, then the Sign-in section. */
async function continueWithoutSigningIn(page: Page) {
  await openKip(page);
  await action(page, 'continue').click();
  return sessionBlock(page);
}

/** From the Sign-in section: Request device access, names this device and sends the request. Returns this device's id. */
async function requestFromSessionBlock(page: Page): Promise<string> {
  const session = shownSessionBlock(page);
  await action(page, 'request-device-access').click();
  await sendDeviceAccessRequest(page);
  await expect(session.locator('h3')).toHaveText('Device access requested');
  return kipUUID(page);
}

test('C4 E1 the choice to continue without signing in is kept across a reload', async ({ page }) => {
  const session = await continueWithoutSigningIn(page);
  await expect(session.locator('h3')).toHaveText('Connected without signing in');

  await page.reload();

  await expect(shownSessionBlock(page).locator('h3')).toHaveText('Connected without signing in');
  await expect(action(page, 'continue')).toHaveCount(0);
});

test('U-A2 C4 first start: Continue without signing in runs KIP read-only, and offers to sign in or request device access', async ({ page }) => {
  const session = await continueWithoutSigningIn(page);

  await expect(session.locator('h3')).toHaveText('Connected without signing in');
  await expect(session.locator('mat-chip')).toHaveText('Read only');
  await expect(action(page, 'request-device-access')).toBeVisible();
  await expect(action(page, 'sign-in')).toBeVisible();
});

test('L-B6 U-A4 C6 device access requested from the Sign-in section and approved: KIP goes on as the device, on the same page', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);

  const loads = countLoads(page);
  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');

  // A first start for the device (L-B5): nothing to choose here, so no question.
  const session = shownSessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`, { timeout: 30_000 });
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');
  expect(new URL(page.url()).hash).toBe('#/options/connection');
  expect(loads()).toBe(0);
});

test('E7 device access denied from the Sign-in section: a toast says so, and the section offers the request again', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);

  await admin.answerAccessRequest(clientId, 'denied');

  await expect(page.locator('.mat-mdc-snack-bar-container')).toContainText('denied');
  await expect(action(page, 'request-device-access')).toBeVisible();
});

test('U-A4 Cancel request: the block offers the request again, and a new request waits on the first, under its name', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);
  await admin.waitForAccessRequest(clientId);

  await action(page, 'cancel-request').click();
  await expect(action(page, 'request-device-access')).toBeVisible();

  // The server still has the first request: KIP waits on it instead of sending a second one, which the
  // server would refuse, and keeps its name, which a device cannot change.
  await action(page, 'request-device-access').click();
  const name = deviceAccessNameField(page);
  await expect(name).toHaveValue(E2E_DEVICE_NAME);
  await expect(name).toBeDisabled();
  await action(page, 'send-request').click();
  await expect(shownSessionBlock(page).locator('h3')).toHaveText('Device access requested');
  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');
  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`, { timeout: 30_000 });
});

test('U-A7 a request approved after Cancel request: the next request takes its token, under its name', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);
  await admin.waitForAccessRequest(clientId);
  await action(page, 'cancel-request').click();
  await expect(action(page, 'request-device-access')).toBeVisible();

  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');

  // The approved request still decides: its name shows, locked, and Send request takes its token.
  await action(page, 'request-device-access').click();
  const name = deviceAccessNameField(page);
  await expect(name).toHaveValue(E2E_DEVICE_NAME);
  await expect(name).toBeDisabled();
  await action(page, 'send-request').click();
  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`, { timeout: 30_000 });
});

test('E8 the connection drops while the Sign-in section request waits: KIP keeps waiting on the same request', async ({ page, context }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);
  await admin.waitForAccessRequest(clientId);

  await context.setOffline(true);
  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');
  await page.waitForEvent('requestfailed', request => request.url().includes('/signalk/v1/requests/'));
  await context.setOffline(false);

  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Device access: ${E2E_DEVICE_NAME}`, { timeout: 30_000 });
});

test('L-B2 Sign in from KIP used without an account: KIP goes on as the user, on the same page', async ({ page }) => {
  const session = await continueWithoutSigningIn(page);
  const loads = countLoads(page);

  await action(page, 'sign-in').click();
  await signIn(page, bench.users.readWrite);

  await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`, { timeout: 30_000 });
  expect(new URL(page.url()).hash).toBe('#/options/connection');
  expect(loads()).toBe(0);
});

test('L-C1 Sign out where the server allows reading: the startup sign-in shows, and offers to continue without signing in', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await sessionBlock(page);

  await action(page, 'sign-out').click();
  await expect(action(page, 'continue')).toBeVisible({ timeout: 30_000 });
  await expect(shell(page)).toHaveCount(0);

  await opensDashboard(page, () => action(page, 'continue').click());
  await expect((await sessionBlock(page)).locator('h3')).toHaveText('Connected without signing in');
});

test('L-C4 D18 Reset connection without a user signed in goes back to the startup sign-in', async ({ page }) => {
  await continueWithoutSigningIn(page);
  await page.getByRole('tab', { name: 'Configuration' }).click();

  await action(page, 'reset-connection').click();

  await expect(action(page, 'continue')).toBeVisible({ timeout: 30_000 });
  await expect(shell(page)).toHaveCount(0);
  await opensDashboard(page, () => action(page, 'continue').click());
});

test('E4 the session cookie is gone (expired): at the next start KIP asks to sign in again, not to continue anonymously', async ({ page, context }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));

  await context.clearCookies();
  await page.reload();

  // Anonymous read is allowed, but this display chose to sign in: the dialog shows.
  await expect(action(page, 'sign-in')).toBeVisible({ timeout: 30_000 });
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
});

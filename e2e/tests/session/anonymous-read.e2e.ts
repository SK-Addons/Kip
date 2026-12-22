import { expect, test, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { action, kipUUID, openKip, restartsKip, sessionBlock, signIn } from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The server with anonymous read (M2+): at the first start the sign-in dialog offers Continue without
// signing in; KIP then runs read-only, and device access is requested from the Session block.
test.use({ baseURL: bench.servers.anonymousRead });

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(bench.servers.anonymousRead); });
test.afterEach(async () => { await admin.dispose(); });

/** First start: Continue without signing in, then the Session block. */
async function continueWithoutSigningIn(page: Page) {
  await openKip(page);
  await action(page, 'continue').click();
  return sessionBlock(page);
}

/** From the Session block: Request device access, then Send request. Returns this display's id. */
async function requestFromSessionBlock(page: Page): Promise<string> {
  const session = page.locator('section[aria-label="Session"]');
  await action(page, 'request-device-access').click();
  await action(page, 'send-request').click();
  await expect(session.locator('h3')).toHaveText('Device access requested');
  return kipUUID(page);
}

test('C4 E1 the choice to continue without signing in is kept across a reload', async ({ page }) => {
  const session = await continueWithoutSigningIn(page);
  await expect(session.locator('h3')).toHaveText('Connected without signing in');

  await page.reload();

  await expect(page.locator('section[aria-label="Session"] h3')).toHaveText('Connected without signing in');
  await expect(action(page, 'continue')).toHaveCount(0);
});

test('U-A2 C4 first start: Continue without signing in runs KIP read-only, and offers to sign in or request device access', async ({ page }) => {
  const session = await continueWithoutSigningIn(page);

  await expect(session.locator('h3')).toHaveText('Connected without signing in');
  await expect(session.locator('mat-chip')).toHaveText('Read only');
  await expect(action(page, 'request-device-access')).toBeVisible();
  await expect(action(page, 'sign-in')).toBeVisible();
});

test('U-A4 C6 device access requested from the Session block and approved: KIP restarts as the device', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);

  // A first start for the device: KIP opens its first dashboard.
  await restartsKip(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));

  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Device access: ${clientId}`);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');
});

test('E7 device access denied from the Session block: a toast says so, and the block offers the request again', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);

  await admin.answerAccessRequest(clientId, 'denied');

  await expect(page.locator('.mat-mdc-snack-bar-container')).toContainText('denied');
  await expect(action(page, 'request-device-access')).toBeVisible();
});

test('U-A4 Cancel request: the block offers the request again, and a new request waits on the first', async ({ page }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);
  await admin.waitForAccessRequest(clientId);

  await action(page, 'cancel-request').click();
  await expect(action(page, 'request-device-access')).toBeVisible();

  // The server still has the first request: KIP waits on it instead of sending a second one, which the
  // server would refuse.
  await requestFromSessionBlock(page);
  await restartsKip(page, () => admin.answerAccessRequest(clientId, 'approved', 'readwrite'));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Device access: ${clientId}`);
});

test('E8 the connection drops while the Session block request waits: KIP keeps waiting on the same request', async ({ page, context }) => {
  await continueWithoutSigningIn(page);
  const clientId = await requestFromSessionBlock(page);
  await admin.waitForAccessRequest(clientId);

  await context.setOffline(true);
  await admin.answerAccessRequest(clientId, 'approved', 'readwrite');
  await page.waitForEvent('requestfailed', request => request.url().includes('/signalk/v1/requests/'));
  await restartsKip(page, () => context.setOffline(false));

  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Device access: ${clientId}`);
});

test('E4 the session cookie is gone (expired): at the next start KIP asks to sign in again, not to continue anonymously', async ({ page, context }) => {
  await openKip(page);
  await restartsKip(page, () => signIn(page, bench.users.readWrite));

  await context.clearCookies();
  await page.reload();

  // Anonymous read is allowed, but this display chose to sign in: the dialog shows.
  await expect(action(page, 'sign-in')).toBeVisible({ timeout: 30_000 });
  await restartsKip(page, () => signIn(page, bench.users.readWrite));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
});

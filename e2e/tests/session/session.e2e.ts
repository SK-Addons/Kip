import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import {
  action, countLoads, openKip, opensDashboard, returnToKipUntil, sessionBlock, shell, shownSessionBlock, signIn, startupScreen
} from '../../support/kip';

// The bench refuses anonymous read and accepts device access requests (M2−).

test('L-C1 C5 Sign out goes back to the startup sign-in, with nothing of the user behind, then opens the first dashboard', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await sessionBlock(page);
  const loads = countLoads(page);

  await action(page, 'sign-out').click();

  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });
  await expect(startupScreen(page)).toBeAttached();
  await expect(shell(page)).toHaveCount(0);
  await expect(page.locator('.sign-in-notice')).toHaveCount(0); // the user asked for it
  const status = await (await page.request.get('/skServer/loginStatus')).json() as { status: string };
  expect(status.status).toBe('notLoggedIn');

  // A step back in the browser does not close the sign-in.
  await page.goBack();
  await expect(action(page, 'request-device')).toBeVisible();

  await opensDashboard(page, () => signIn(page, bench.users.readOnly));
  await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.users.readOnly}`);
  expect(loads()).toBe(0);
});

test('L-B1 U-C2 Switch user: the dialog opens over KIP, which goes on as the other user on the same page', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  const session = await sessionBlock(page);
  const loads = countLoads(page);

  await action(page, 'switch-user').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.cdk-overlay-backdrop.dialogBackdrop')).toBeAttached();
  await expect(shell(page)).toBeAttached();
  await signIn(page, bench.users.readOnly);

  await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readOnly}`, { timeout: 30_000 });
  await expect(session.locator('mat-chip')).toHaveText('Read only');
  expect(new URL(page.url()).hash).toBe('#/options/connection');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(loads()).toBe(0);
});

test('L-B3 L-B4 Switch user: a wrong password keeps the dialog open, closing it changes nothing', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  const session = await sessionBlock(page);

  await action(page, 'switch-user').click();
  await signIn(page, bench.users.readOnly, 'wrong-password');
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
  expect(new URL(page.url()).hash).toBe('#/options/connection');
});

test('L-C3 E4 the session ends by itself while KIP runs: the startup sign-in says why, then the first dashboard', async ({ page, context }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await sessionBlock(page);

  await context.clearCookies();
  await returnToKipUntil(page, () => expect(page.locator('.sign-in-notice')).toContainText('session has ended', { timeout: 3_000 }));
  await expect(shell(page)).toHaveCount(0);

  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
});

test('L-A7 an address with a route is followed, after the sign-in and across a reload', async ({ page }) => {
  await openKip(page, 'options/connection');
  await signIn(page, bench.users.readWrite);
  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);

  await page.reload();
  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
});

for (const route of ['dashboard/99', 'dashboard/helm', 'nowhere']) {
  test(`L-A7 an address that leads nowhere (#/${route}) opens the first dashboard`, async ({ page }) => {
    await openKip(page, route);
    await signIn(page, bench.users.readWrite);

    await page.waitForURL(/#\/(dashboard|chartplotter)\/0$/, { timeout: 30_000 });
    await expect(shell(page)).toBeAttached();
  });
}

test('U-A3 same user on two devices: signing out on one keeps the other signed in', async ({ page, browser }) => {
  const phone = await (await browser.newContext()).newPage();
  for (const device of [page, phone]) {
    await openKip(device);
    await opensDashboard(device, () => signIn(device, bench.users.readWrite));
  }

  await sessionBlock(page);
  await action(page, 'sign-out').click();
  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });

  await expect((await sessionBlock(phone)).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
  await phone.reload();
  await expect(shownSessionBlock(phone).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
  await phone.context().close();
});

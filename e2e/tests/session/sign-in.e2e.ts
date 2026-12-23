import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import { action, openKip, opensDashboard, sessionBlock, shownSessionBlock, signIn } from '../../support/kip';

// The bench refuses anonymous read and accepts device access requests (M2−).

test('C5 U-A2 C2 signing in at startup opens KIP as that user', async ({ page }) => {
  await openKip(page);
  await expect(action(page, 'request-device')).toBeVisible();

  await opensDashboard(page, () => signIn(page, bench.users.readWrite));

  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');
});

test('E1 the session survives a reload and a new tab (the cookie persists)', async ({ page, context }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await expect((await sessionBlock(page)).locator('h3')).toContainText(bench.users.readWrite);

  await page.reload();
  await expect(shownSessionBlock(page).locator('h3')).toContainText(bench.users.readWrite);

  const tab = await context.newPage();
  await expect((await sessionBlock(tab)).locator('h3')).toContainText(bench.users.readWrite);
  await expect(action(tab, 'sign-in')).toHaveCount(0);
});

test('C3 a read-only user is told it cannot change the boat data', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readOnly));

  const session = await sessionBlock(page);
  await expect(session.locator('mat-chip')).toHaveText('Read only');
  await expect(session).toContainText('you can view the boat data but not change it');
});

test('a wrong password keeps the sign-in dialog open with an error', async ({ page }) => {
  await openKip(page);
  await signIn(page, bench.users.readWrite, 'wrong-password');

  await expect(page.getByRole('alert')).toBeVisible();
  await expect(action(page, 'sign-in')).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { bench } from '../support/bench';
import { action, changeSpeedUnit, openKip, restartsKip, sessionBlock, signIn, speedUnit } from '../support/kip';

// The bench refuses anonymous read and accepts device access requests (M2−).

test('C2 C5 Sign out ends the session; without anonymous read, the sign-in dialog comes back', async ({ page }) => {
  await openKip(page);
  await restartsKip(page, () => signIn(page, bench.users.readWrite));
  await sessionBlock(page);

  await action(page, 'sign-out').click();

  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });
  const status = await (await page.request.get('/skServer/loginStatus')).json() as { status: string };
  expect(status.status).toBe('notLoggedIn');
});

test('U-C2 Switch user: KIP restarts with the other user, on the same page', async ({ page }) => {
  await openKip(page);
  await restartsKip(page, () => signIn(page, bench.users.readWrite));
  const session = await sessionBlock(page);

  await action(page, 'switch-user').click();
  await signIn(page, bench.users.readOnly);

  await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.users.readOnly}`, { timeout: 30_000 });
  await expect(session.locator('mat-chip')).toHaveText('Read only');
});

test('U-A3 same user on two devices: a saved change shows on the other after a reload; signing out on one keeps the other', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const phone = await (await browser.newContext()).newPage();
  for (const device of [page, phone]) {
    await openKip(device);
    await restartsKip(device, () => signIn(device, bench.users.crew));
  }

  const { chosen } = await changeSpeedUnit(page);
  await expect(page.locator('.mat-mdc-snack-bar-container')).toContainText('saved');

  await phone.reload();
  await expect(await speedUnit(phone)).toHaveText(chosen);

  await page.getByRole('tab', { name: 'Connectivity' }).click();
  await action(page, 'sign-out').click();
  await expect(action(page, 'request-device')).toBeVisible({ timeout: 30_000 });

  await phone.reload();
  await expect((await sessionBlock(phone)).locator('h3')).toHaveText(`Signed in as: ${bench.users.crew}`);
  await phone.context().close();
});

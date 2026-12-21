import { expect, test } from '@playwright/test';
import { bench } from '../support/bench';
import { action, openKip, restartsKip, sessionBlock, signIn } from '../support/kip';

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

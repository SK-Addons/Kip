import { expect, test } from '@playwright/test';
import { returnToKip, sessionBlock, signInAsNewUser } from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The administrator lowers a user's rights in the Admin UI while KIP runs (E5). What a save does then
// belongs to the configuration: `storage/save-refused.e2e.ts`. The bench refuses anonymous read (M2−).

test('E5 rights lowered while KIP runs: the next session check shows the new level', async ({ page }) => {
  const admin = await SignalKAdmin.signIn();
  const username = `e2e-rights-e5-${Date.now()}`;
  await signInAsNewUser(page, admin, username);
  const session = await sessionBlock(page);
  await expect(session.locator('mat-chip')).toHaveText('Read/Write');

  await admin.setUserPermissions(username, 'readonly');

  // A check answered a moment ago serves the next one: come back to the tab until KIP checks again.
  await expect(async () => {
    await returnToKip(page);
    await expect(session.locator('mat-chip')).toHaveText('Read only', { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await admin.deleteUser(username);
  await admin.dispose();
});

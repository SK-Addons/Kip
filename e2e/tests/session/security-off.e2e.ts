import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import { openKip, sessionBlock } from '../../support/kip';

// The server's security is off (M1): no sign-in, everyone has full access. Where the configuration is
// kept: `storage/browser-config.e2e.ts`.
test.use({ baseURL: bench.servers.securityOff });

test('U-A1 C1 C8 first start: KIP starts at once, with full access and nothing to sign in to', async ({ page }) => {
  await openKip(page);

  // No sign-in dialog: a dashboard shows.
  await page.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const session = await sessionBlock(page);
  await expect(session.locator('h3')).toHaveText('Connected, server security is off');
  await expect(session.locator('mat-chip')).toHaveText('Full access');
  // Not even device access: there is nothing to sign in to.
  await expect(session.locator('[data-action]')).toHaveCount(0);
});

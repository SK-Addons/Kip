import { expect, test } from '@playwright/test';
import { bench } from '../../support/bench';
import { action, openKip, opensDashboard, sessionBlock, signIn, signInAtProvider } from '../../support/kip';

// A server with SSO and no anonymous read (M3−). The provider uses a self-signed certificate.
test.use({ ignoreHTTPSErrors: true });

test.describe('SSO sign-in from the dialog', () => {
  test.use({ baseURL: bench.servers.sso });

  test('U-A2 D13 the dialog offers the provider first; signing in there opens KIP as that user', async ({ page }) => {
    await openKip(page);

    await action(page, 'sso').click();
    await opensDashboard(page, () => signInAtProvider(page, bench.ssoUsers.crew));

    const session = await sessionBlock(page);
    await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.ssoUsers.crew}`);
    await expect(session.locator('mat-chip')).toHaveText('Read/Write');
  });

  test('D13 Use another account shows the form, and a local account signs in as usual', async ({ page }) => {
    await openKip(page);

    // The way back from the form, then the form again.
    await action(page, 'use-account').click();
    await page.keyboard.press('Escape');
    await expect(action(page, 'sso')).toBeVisible();

    await action(page, 'use-account').click();
    await opensDashboard(page, () => signIn(page, bench.users.readWrite));

    await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
  });

  test('D15 Sign out leaves Signal K only: the dialog shows, and the provider signs in again without its form', async ({ page }) => {
    await openKip(page);
    await action(page, 'sso').click();
    await opensDashboard(page, () => signInAtProvider(page, bench.ssoUsers.guest));
    await sessionBlock(page);

    await action(page, 'sign-out').click();

    await expect(action(page, 'sso')).toBeVisible({ timeout: 30_000 });
    // The provider's session is still open: no form this time. After a Sign out, KIP opens its first dashboard.
    await opensDashboard(page, () => action(page, 'sso').click());
    await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.ssoUsers.guest}`);
  });
});

test.describe('Switch user with SSO', () => {
  test.use({ baseURL: bench.servers.sso });

  test('L-B7 the provider sends KIP back to the page it left', async ({ page }) => {
    await openKip(page);
    await action(page, 'use-account').click();
    await opensDashboard(page, () => signIn(page, bench.users.readWrite));
    const session = await sessionBlock(page);

    await action(page, 'switch-user').click();
    await action(page, 'sso').click();
    await signInAtProvider(page, bench.ssoUsers.crew);

    await expect(session.locator('h3')).toHaveText(`Signed in as: ${bench.ssoUsers.crew}`, { timeout: 30_000 });
  });
});

test.describe('automatic SSO sign-in', () => {
  test.use({ baseURL: bench.servers.ssoAuto });

  test('D14 at the first start KIP goes to the provider by itself', async ({ page }) => {
    await openKip(page);

    await opensDashboard(page, () => signInAtProvider(page, bench.ssoUsers.crew));

    await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.ssoUsers.crew}`);
  });

  test('D14 D15 after Sign out KIP does not go back to the provider by itself: the dialog shows', async ({ page }) => {
    await openKip(page);
    await opensDashboard(page, () => signInAtProvider(page, bench.ssoUsers.crew));
    await sessionBlock(page);

    await action(page, 'sign-out').click();
    await expect(action(page, 'sso')).toBeVisible({ timeout: 30_000 });

    await page.reload();
    await expect(action(page, 'sso')).toBeVisible();
    expect(new URL(page.url()).origin).toBe(bench.servers.ssoAuto);
  });

  test('E11 back from SSO without a session: KIP tries 3 times, then shows the dialog; a session resets the count', async ({ page }) => {
    test.setTimeout(60_000);
    // Each automatic attempt comes back to KIP without a session, as when the provider's answer never
    // reaches the server. Playwright cannot stop the provider's redirect to the server, so the attempt is
    // turned back where it starts: at the server's SSO sign-in address.
    const SSO_LOGIN = '**/signalk/v1/auth/oidc/login**';
    let attempts = 0;
    await page.route(SSO_LOGIN, route => {
      attempts++;
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(bench.kipPath)})</script>` });
    });

    await openKip(page);
    await expect(action(page, 'sso')).toBeVisible({ timeout: 30_000 });
    expect(attempts).toBe(3);

    // A session comes back (a local account here): the count starts over.
    await page.unroute(SSO_LOGIN);
    await action(page, 'use-account').click();
    await opensDashboard(page, () => signIn(page, bench.users.readWrite));

    // The session ends (its cookie is gone): KIP goes to the provider by itself again.
    await page.context().clearCookies({ domain: 'localhost' });
    await openKip(page);
    await opensDashboard(page, () => signInAtProvider(page, bench.ssoUsers.crew));
    await expect((await sessionBlock(page)).locator('h3')).toHaveText(`Signed in as: ${bench.ssoUsers.crew}`);
  });
});

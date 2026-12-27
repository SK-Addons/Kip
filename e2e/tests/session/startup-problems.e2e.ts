import { expect, test, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { action, countLoads, openKip, opensDashboard, sessionBlock, shell, shownSessionBlock, signIn, startupScreen } from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// What KIP does when the server or the connection fails it while it starts (R1 to R4). The failures of R1 to R3 are
// played in the browser: the bench's servers are shared, and a server that is off could not serve KIP at all.

const DISCOVERY = /\/signalk\/?$/;
const CONFIGURATION = '**/signalk/v1/applicationData/user/kip/13/default';

const fail = (page: Page, url: string | RegExp, status = 502) => page.route(url, route => route.fulfill({ status, body: 'Bad gateway' }));
const problem = (page: Page) => page.getByRole('dialog').filter({ hasText: 'KIP Cannot Start' });
/** KIP checks at once when the device is back on its network. */
const backOnNetwork = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

test('R1 the server does not answer at startup: KIP says so, tries again, and starts by itself', async ({ page }) => {
  await fail(page, DISCOVERY);
  await openKip(page);
  await expect(page.locator('#loader-status')).toHaveText('Cannot reach the Signal K server. Trying again...');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const loads = countLoads(page);

  await page.unroute(DISCOVERY);

  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  expect(loads()).toBe(0);
});

test('R2 still no answer: a message with Try again, and KIP goes on by itself once the server is back', async ({ page }) => {
  test.setTimeout(90_000);
  await fail(page, DISCOVERY);
  await openKip(page);
  await expect(problem(page)).toContainText('Check the Signal K server and your connection', { timeout: 30_000 });

  // Try again starts over; still nothing.
  await action(page, 'primary').click();
  await expect(page.locator('#loader-status')).toHaveText('Cannot reach the Signal K server. Trying again...');
  await expect(problem(page)).toBeVisible({ timeout: 30_000 });

  await page.unroute(DISCOVERY);
  await backOnNetwork(page);

  await expect(problem(page)).toHaveCount(0);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
});

test('R3 the configuration cannot be read while another user takes over: nothing opens, then the same page', async ({ page }) => {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  await sessionBlock(page);
  const loads = countLoads(page);

  await fail(page, CONFIGURATION, 500);
  await action(page, 'switch-user').click();
  await signIn(page, bench.users.readOnly);
  await expect(startupScreen(page).getByRole('status')).toHaveText('The Signal K server could not read your configuration. Trying again...');
  await expect(shell(page)).toHaveCount(0);
  await expect(page.locator('.mat-mdc-snack-bar-container')).toHaveCount(0);

  await page.unroute(CONFIGURATION);

  await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Signed in as: ${bench.users.readOnly}`, { timeout: 30_000 });
  expect(new URL(page.url()).hash).toBe('#/options/connection');
  expect(loads()).toBe(0);
});

test.describe('R4 a configuration KIP cannot use', () => {
  const NEWER = { app: { configVersion: 99 }, theme: null, dashboards: [] };
  const question = (page: Page) => page.getByRole('dialog').filter({ hasText: 'Unsupported Configuration' });
  let admin: SignalKAdmin;

  /** Adds a user whose configuration on the server comes from a newer KIP. */
  const addUserOfNewerKip = async (username: string): Promise<void> => {
    await admin.addUser(username, 'readwrite');
    await admin.saveConfiguration(username, NEWER);
  };
  const versionsOf = async (username: string) =>
    Object.entries(await admin.configurationsOf(username)).map(([name, { app }]) => [name.replace(/-copy-.*/, '-copy'), app.configVersion]);

  test.beforeAll(async () => { admin = await SignalKAdmin.signIn(); });
  test.afterAll(() => admin.dispose());

  test('at startup, Start fresh opens a new configuration and keeps a copy of the old one', async ({ page }) => {
    await addUserOfNewerKip('newer-fresh');
    await openKip(page);
    await signIn(page, 'newer-fresh');
    await expect(question(page)).toContainText('newer, unsupported version of KIP', { timeout: 30_000 });
    await expect(shell(page)).toHaveCount(0);

    await opensDashboard(page, () => action(page, 'primary').click());

    expect((await versionsOf('newer-fresh')).sort()).toEqual([['default', 13], ['default-copy', 99]]);
  });

  test('at startup, Cancel goes back to the sign-in and changes nothing', async ({ page }) => {
    await addUserOfNewerKip('newer-cancel');
    await openKip(page);
    await signIn(page, 'newer-cancel');
    await expect(question(page)).toBeVisible({ timeout: 30_000 });

    await action(page, 'secondary').click();

    await expect(page.locator('sign-in-dialog')).toBeVisible();
    expect(await versionsOf('newer-cancel')).toEqual([['default', 99]]);
    await opensDashboard(page, () => signIn(page, bench.users.readWrite));
  });

  test('while switching user, Cancel leaves the user signed in where they are', async ({ page }) => {
    await addUserOfNewerKip('newer-switch-cancel');
    await openKip(page);
    await opensDashboard(page, () => signIn(page, bench.users.readWrite));
    await sessionBlock(page);
    const loads = countLoads(page);

    await action(page, 'switch-user').click();
    await signIn(page, 'newer-switch-cancel');
    await expect(question(page)).toBeVisible();
    await expect(shell(page)).toBeAttached();
    await action(page, 'secondary').click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(shownSessionBlock(page).locator('h3')).toHaveText(`Signed in as: ${bench.users.readWrite}`);
    expect(await (await page.context().request.get('/skServer/loginStatus')).json()).toMatchObject({ username: bench.users.readWrite });
    expect(await versionsOf('newer-switch-cancel')).toEqual([['default', 99]]);
    expect(new URL(page.url()).hash).toBe('#/options/connection');
    expect(loads()).toBe(0);
  });

  test('while switching user, Start fresh asks once, then opens the new configuration on the same page', async ({ page }) => {
    await addUserOfNewerKip('newer-switch-fresh');
    await openKip(page);
    await opensDashboard(page, () => signIn(page, bench.users.readWrite));
    await sessionBlock(page);
    const loads = countLoads(page);

    await action(page, 'switch-user').click();
    await signIn(page, 'newer-switch-fresh');
    await expect(question(page)).toBeVisible();
    await action(page, 'primary').click();

    // Asked a second time, the question would hold the save back.
    await expect.poll(async () => (await versionsOf('newer-switch-fresh')).sort()).toEqual([['default', 13], ['default-copy', 99]]);
    await expect(shownSessionBlock(page).locator('h3')).toHaveText('Signed in as: newer-switch-fresh', { timeout: 30_000 });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe('#/options/connection');
    expect(loads()).toBe(0);
  });

  test('a read-only user is told, and gets a fresh configuration for the visit: nothing is saved', async ({ page }) => {
    await addUserOfNewerKip('newer-read-only');
    await admin.setUserPermissions('newer-read-only', 'readonly');
    await openKip(page);
    await signIn(page, 'newer-read-only');
    await expect(question(page)).toContainText('for this visit', { timeout: 30_000 });

    await opensDashboard(page, () => action(page, 'primary').click());

    expect(await versionsOf('newer-read-only')).toEqual([['default', 99]]);
  });
});

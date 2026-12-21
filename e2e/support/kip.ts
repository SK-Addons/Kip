import { expect, type Locator, type Page } from '@playwright/test';
import { bench } from './bench';
import type { SignalKAdmin } from './signalk-admin';

/**
 * A button by what it does (`data-action`), never by its label: labels can change freely.
 *
 * @param page The KIP page.
 * @param name The `data-action` value, such as `sign-in`.
 * @returns The visible button with that action.
 */
export function action(page: Page, name: string): Locator {
  return page.locator(`[data-action="${name}"]:visible`);
}

/**
 * Opens KIP from the bench's Signal K.
 *
 * @param page The page to use.
 * @param route A KIP route, such as `options`; the start page when left out.
 */
export async function openKip(page: Page, route = ''): Promise<void> {
  await page.goto(route ? `${bench.kipPath}#/${route}` : bench.kipPath);
}

/**
 * Fills and sends the sign-in dialog's form.
 *
 * @param page The page that shows the sign-in dialog.
 * @param username A bench account.
 */
export async function signIn(page: Page, username: string): Promise<void> {
  const user = page.locator('input[formcontrolname="username"]');
  const password = page.locator('input[formcontrolname="password"]');
  // The dialog moves the focus to the user field once it has opened: text typed before then can land in
  // the wrong field. Fill again until both fields hold what was typed.
  await expect(async () => {
    await user.fill(username);
    await password.fill(bench.password);
    await expect(user).toHaveValue(username, { timeout: 1_000 });
    await expect(password).toHaveValue(bench.password, { timeout: 1_000 });
  }).toPass();
  await action(page, 'sign-in').click();
}

/**
 * Runs what makes KIP restart (a sign-in, an approved device access), then waits until KIP has started
 * again and shows a dashboard. A first start restarts KIP once more (it sets up the configuration on
 * the server), so a single page load is not enough: KIP opens a dashboard only once it is done.
 *
 * @param page The KIP page, opened at KIP's start page.
 * @param cause What restarts KIP.
 * @example await restartsKip(page, () => signIn(page, 'skipper'));
 */
export async function restartsKip(page: Page, cause: () => Promise<void>): Promise<void> {
  await cause();
  await page.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/, { timeout: 30_000 });
}

/**
 * From the startup sign-in dialog: Request device access, then Send request.
 *
 * @param page A new page: KIP is opened at its start page.
 * @returns The device's id (`kipUUID`), which the request names.
 */
export async function requestDeviceAccessAtStartup(page: Page): Promise<string> {
  await openKip(page);
  await action(page, 'request-device').click();
  await action(page, 'send-request').click();
  return kipUUID(page);
}

/**
 * Signs a user in to Signal K in this browser, outside KIP: what the Admin UI does in another tab. The
 * server's session cookie is then shared with KIP's tab.
 *
 * @param page The KIP page; its browser context gets the cookie.
 * @param username A bench account.
 */
export async function signInInAnotherTab(page: Page, username: string): Promise<void> {
  const answer = await page.context().request.post('/signalk/v1/auth/login', {
    data: { username, password: bench.password, rememberMe: true }
  });
  if (!answer.ok()) throw new Error(`Sign-in of ${username} outside KIP failed: ${answer.status()}`);
}

/**
 * Hides KIP's tab, then shows it again, as when the user comes back to it from another tab. Headless
 * tabs are always visible, so the browser's visibility events are played on the page.
 *
 * @param page The KIP page.
 */
export async function returnToKip(page: Page): Promise<void> {
  await page.evaluate(() => {
    const show = (state: DocumentVisibilityState): void => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    show('hidden');
    show('visible');
  });
}

/**
 * The id this browser's KIP uses as its device (`kipUUID`), which a device access request names.
 *
 * @param page A page where KIP has started.
 * @returns The id.
 */
export async function kipUUID(page: Page): Promise<string> {
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('connectionConfig') ?? '{}') as { kipUUID?: string }).kipUUID);
  if (!id) throw new Error('KIP has no kipUUID yet');
  return id;
}

/**
 * Opens Settings › Connectivity and returns its Session block.
 *
 * @param page The KIP page.
 * @returns The Session block.
 */
export async function sessionBlock(page: Page): Promise<Locator> {
  await openKip(page, 'options');
  return page.locator('section[aria-label="Session"]');
}

/**
 * Signs in on the bench's SSO provider page, where KIP sent the browser. The provider then sends it back
 * to KIP through Signal K.
 *
 * @param page The page now on the provider's sign-in form.
 * @param username A bench SSO account.
 */
export async function signInAtProvider(page: Page, username: string): Promise<void> {
  await page.waitForURL(url => url.origin === bench.ssoProvider);
  await page.locator('#username-textfield').fill(username);
  await page.locator('#password-textfield').fill(bench.password);
  await page.locator('#sign-in-button').click();
}

/**
 * Settings › Units › Speed. Outside the session UI, controls have no `data-action`: the tab is found by
 * role and name, the field by its label, which is the unit group's key, not text meant for users.
 *
 * @param page The KIP page.
 * @returns The Speed unit's select.
 */
export async function speedUnit(page: Page): Promise<Locator> {
  await openKip(page, 'options');
  await page.getByRole('tab', { name: 'Units' }).click();
  return page.locator('settings-units mat-form-field', { has: page.locator('mat-label', { hasText: /^Speed$/ }) })
    .locator('mat-select');
}

/**
 * Picks another Speed unit in Settings › Units, then saves: a change to the user's configuration.
 *
 * @param page The KIP page.
 * @returns The unit before, and the unit chosen.
 */
export async function changeSpeedUnit(page: Page): Promise<{ before: string; chosen: string }> {
  const speed = await speedUnit(page);
  const before = (await speed.innerText()).trim();
  await speed.click();
  const option = page.locator('mat-option').filter({ hasNotText: before }).first();
  const chosen = (await option.innerText()).trim();
  await option.click();
  await expect(speed).toHaveText(chosen);
  await page.locator('settings-units button[type="submit"]').click();
  return { before, chosen };
}

/**
 * Adds a Read/Write user of the test's own, then signs in with it at startup. For a test that changes the
 * user's rights: the bench's accounts keep theirs for the other tests.
 *
 * @param page A new page.
 * @param admin The bench's admin.
 * @param username A name no other test uses.
 */
export async function signInAsNewUser(page: Page, admin: SignalKAdmin, username: string): Promise<void> {
  await admin.addUser(username, 'readwrite');
  await openKip(page);
  await restartsKip(page, () => signIn(page, username));
}

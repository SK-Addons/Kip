import { expect, type Locator, type Page } from '@playwright/test';
import { bench } from './bench';
import type { SignalKAdmin, TPermission } from './signalk-admin';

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
 * A switch of the Options page, by the start of its name: its hint is part of it.
 *
 * @param page The KIP page.
 * @param name Its label, such as `Disable notifications`.
 * @returns The switch.
 */
export function optionSwitch(page: Page, name: string): Locator {
  return page.getByRole('switch', { name: new RegExp(`^${name}`) });
}

/**
 * Opens KIP from the bench's Signal K.
 *
 * @param page The page to use.
 * @param route A KIP route, such as `options/units`; the start page when left out.
 */
export async function openKip(page: Page, route = ''): Promise<void> {
  await page.goto(route ? `${bench.kipPath}#/${route}` : bench.kipPath);
}

/**
 * Fills and sends the sign-in dialog's form.
 *
 * @param page The page that shows the sign-in dialog.
 * @param username A bench account.
 * @param typed The password typed: the bench's, unless the test needs a wrong one.
 */
export async function signIn(page: Page, username: string, typed: string = bench.password): Promise<void> {
  const user = page.locator('input[formcontrolname="username"]');
  const password = page.locator('input[formcontrolname="password"]');
  // The dialog moves the focus to the user field once it has opened: text typed before then can land in
  // the wrong field. Fill again until both fields hold what was typed.
  await expect(async () => {
    await user.fill(username);
    await password.fill(typed);
    await expect(user).toHaveValue(username, { timeout: 1_000 });
    await expect(password).toHaveValue(typed, { timeout: 1_000 });
  }).toPass();
  // The Sign-in section behind the dialog has a Sign in button too.
  await page.locator('sign-in-dialog [data-action="sign-in"]').click();
}

/**
 * Runs what ends the startup sign-in (a sign-in, an approved device access), then waits until KIP shows a
 * dashboard. A first start shows one only once its configuration is set up on the server.
 *
 * @param page The KIP page, opened at KIP's start page.
 * @param cause What ends the sign-in.
 * @example await opensDashboard(page, () => signIn(page, 'skipper'));
 */
export async function opensDashboard(page: Page, cause: () => Promise<void>): Promise<void> {
  await cause();
  await page.waitForURL(/#\/(dashboard|chartplotter)\/\d+$/, { timeout: 30_000 });
  await expect(shell(page)).toBeAttached({ timeout: 30_000 });
}

/** What KIP shows for a session: absent while the startup screen shows, with or without the sign-in. */
export const shell = (page: Page): Locator => page.locator('kip-session-shell');

/** The Sign-in section of the page shown: KIP is not moved to it, as `sessionBlock()` does. */
export const shownSessionBlock = (page: Page): Locator => page.locator('settings-session');

/** The startup screen of a running KIP: no session behind the sign-in. */
export const startupScreen = (page: Page): Locator => page.locator('kip-startup-screen');

/**
 * Counts the page loads from now on: a session is replaced without one.
 *
 * @example const loads = countLoads(page); …; expect(loads()).toBe(0);
 */
export function countLoads(page: Page): () => number {
  let loads = 0;
  page.on('load', () => loads++);
  return () => loads;
}

/** The name field of the Request Device Access dialog: Options › Connection has one too, under it. */
export const deviceAccessNameField = (page: Page): Locator =>
  page.getByRole('dialog').getByRole('textbox', { name: 'Name of this device' });

/** The name `sendDeviceAccessRequest` gives a device: the Sign-in section shows the device by it. */
export const E2E_DEVICE_NAME = 'E2E device';

/**
 * In the Request Device Access dialog: names this device, then Send request.
 *
 * @param page The KIP page, with the dialog open.
 * @param deviceName The name the request sends.
 */
export async function sendDeviceAccessRequest(page: Page, deviceName = E2E_DEVICE_NAME): Promise<void> {
  await deviceAccessNameField(page).fill(deviceName);
  await action(page, 'send-request').click();
}

/**
 * From the startup sign-in dialog: Request device access, then names this device and sends the request.
 *
 * @param page A new page: KIP is opened at its start page.
 * @returns The device's id (`kipUUID`), which the request names.
 */
export async function requestDeviceAccessAtStartup(page: Page): Promise<string> {
  await openKip(page);
  await action(page, 'request-device').click();
  await sendDeviceAccessRequest(page);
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
 * Comes back to KIP's tab until something shows: a session check answered a moment ago serves the next one.
 *
 * @param page The KIP page.
 * @param seen Passes once KIP has checked its session again.
 * @example await returnToKipUntil(page, () => expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 3_000 }));
 */
export async function returnToKipUntil(page: Page, seen: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await returnToKip(page);
    await seen();
  }).toPass({ timeout: 30_000 });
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
 * Opens Options › Connection and returns its Sign-in section.
 *
 * @param page The KIP page.
 * @returns The Sign-in section.
 */
export async function sessionBlock(page: Page): Promise<Locator> {
  await openKip(page, 'options/connection');
  return shownSessionBlock(page);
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
 * Options › Units › Speed. Outside the session UI, controls have no `data-action`: the tab is opened by
 * its address, the field found by its label, which is the unit group's key, not text meant for users.
 *
 * @param page The KIP page.
 * @returns The Speed unit's select.
 */
export async function speedUnit(page: Page): Promise<Locator> {
  await openKip(page, 'options/units');
  return page.locator('units-tab mat-form-field', { has: page.locator('mat-label', { hasText: /^Speed$/ }) })
    .locator('mat-select');
}

/**
 * Picks another Speed unit in Options › Units: a change to the user's configuration, saved at once.
 *
 * @param page The KIP page.
 * @param except A unit not to pick either, such as another profile's.
 * @returns The unit before, and the unit chosen.
 */
export async function changeSpeedUnit(page: Page, except?: string): Promise<{ before: string; chosen: string }> {
  const speed = await speedUnit(page);
  const before = (await speed.innerText()).trim();
  await speed.click();
  const option = page.locator('mat-option').filter({ hasNotText: before }).filter({ hasNotText: except ?? before }).first();
  // The field shows the name of the unit alone, without what it means.
  const chosen = (await option.locator('.name').innerText()).trim();
  await option.click();
  await expect(speed).toHaveText(chosen);
  return { before, chosen };
}

/**
 * Adds a user of the test's own, then signs in with it at startup. For a test that changes the user's rights,
 * or needs a user who has never started KIP: the bench's accounts keep theirs for the other tests.
 *
 * @param page A new page.
 * @param admin The bench's admin.
 * @param username A name no other test uses.
 * @param permissions The user's access level: Read/Write unless the test needs another.
 */
export async function signInAsNewUser(page: Page, admin: SignalKAdmin, username: string, permissions: TPermission = 'readwrite'): Promise<void> {
  await admin.addUser(username, permissions);
  await openKip(page);
  await opensDashboard(page, () => signIn(page, username));
}

/**
 * Opens Options › Configurations, on its profiles or, for an admin, its templates.
 *
 * @param page The KIP page.
 * @param view The list shown.
 */
export async function openConfigurations(page: Page, view: 'profiles' | 'templates' = 'profiles'): Promise<void> {
  await openKip(page, 'options/configurations');
  if (view === 'templates') await page.locator('configurations-tab mat-button-toggle', { hasText: 'Templates' }).click();
  await expect(action(page, 'new')).toBeEnabled();
}

/** The rows of the list shown in Options › Configurations. */
const configurationRows = (page: Page): Locator => page.locator('configurations-tab button[list-row]');

/**
 * A row of the list shown in Options › Configurations: its button opens the entry's actions.
 *
 * @param page The KIP page, on the Configurations tab.
 * @param name The profile's or template's name.
 * @returns The row.
 */
export function configurationRow(page: Page, name: string): Locator {
  return configurationRows(page).filter({ has: page.locator('.name').getByText(name, { exact: true }) });
}

/** The name of the open profile, or of the template being edited, in the list shown. */
export const shownConfiguration = (page: Page): Locator => configurationRows(page).and(page.locator('[aria-current="true"]')).locator('.name');

/**
 * Opens a row's actions, then chooses one.
 *
 * @param page The KIP page, on the Configurations tab.
 * @param name The profile's or template's name.
 * @param key The action's `data-action`, such as `open` or `set-default`.
 */
export async function chooseEntryAction(page: Page, name: string, key: string): Promise<void> {
  await configurationRow(page, name).click();
  await action(page, key).click();
}

/**
 * New, in the list shown: names it, picks what it starts from, then Create. A profile opens; a template is edited.
 * Both show their first dashboard.
 *
 * @param page The KIP page, on the Configurations tab.
 * @param name Its name.
 * @param source The label of what it starts from: None unless the test needs another.
 */
export async function newConfiguration(page: Page, name: string, source?: string): Promise<void> {
  await action(page, 'new').click();
  await page.locator('[formcontrolname="name"]').fill(name);
  if (source) {
    await page.locator('[formcontrolname="source"]').click();
    await page.getByRole('option', { name: source }).click();
  }
  await action(page, 'submit').click();
  await opensFirstDashboard(page);
}

/**
 * Waits until KIP shows the first dashboard, as it does once a whole configuration replaced the one shown (a profile
 * opened or uploaded, a template edited or done with). Call it from another page: on the first dashboard, it waits for
 * nothing.
 *
 * @param page The KIP page.
 */
export async function opensFirstDashboard(page: Page): Promise<void> {
  await page.waitForURL(/#\/(dashboard|chartplotter)\/0$/);
}

/**
 * Delete, in a row's actions, then the question's Delete: the row goes.
 *
 * @param page The KIP page, on the Configurations tab.
 * @param name The profile's or template's name.
 */
export async function deleteConfiguration(page: Page, name: string): Promise<void> {
  await chooseEntryAction(page, name, 'delete');
  await action(page, 'submit').click();
  await expect(configurationRow(page, name)).toHaveCount(0);
}

/** The banner of the template mode: shown on every page while a template is edited. */
export const templateBanner = (page: Page): Locator => page.locator('kip-template-banner [role="status"]');

/**
 * A toast, by part of its text.
 *
 * @param page The KIP page.
 * @param text Part of the message.
 * @returns The toast.
 */
export const toast = (page: Page, text: string | RegExp): Locator => page.locator('.mat-mdc-snack-bar-container', { hasText: text });

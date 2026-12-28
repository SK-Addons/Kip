import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  action, changeSpeedUnit, chooseEntryAction, configurationRow, newConfiguration, openConfigurations, opensFirstDashboard,
  signInAsNewUser, speedUnit, templateBanner
} from '../../support/kip';
import { SignalKAdmin, type TPermission } from '../../support/signalk-admin';

// The templates, in Global, which an admin edits in Options › Configurations (profiles-scenarios.md). Each test signs in
// as an admin of its own, whose profiles no other test sees; the templates are Global's, so their names carry the
// test's time. The bench refuses anonymous read (M2−).

let admin: SignalKAdmin;
const users: string[] = [];
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => {
  for (const username of users.splice(0)) await admin.deleteUser(username);
  await admin.dispose();
});

/** Signs in as a new user, who is deleted after the test. */
async function signInAsTestUser(page: Page, role: string, permissions: TPermission): Promise<void> {
  const username = `e2e-${role}-${Date.now()}`;
  users.push(username);
  await signInAsNewUser(page, admin, username, permissions);
}

/**
 * Makes a template from None and edits it: its speed unit becomes another than the profile's.
 *
 * @returns The profile's speed unit, and the template's.
 */
async function editNewTemplate(page: Page, name: string): Promise<{ before: string; chosen: string }> {
  await openConfigurations(page, 'templates');
  await newConfiguration(page, name);
  await expect(templateBanner(page)).toContainText(name);
  return changeSpeedUnit(page);
}

/** The speed unit a new Read/Write user starts with, signed in on a device of their own. */
async function newcomerSpeedUnit(browser: Browser, role: string): Promise<string> {
  const page = await (await browser.newContext()).newPage();
  await signInAsTestUser(page, role, 'readwrite');
  const unit = (await (await speedUnit(page)).innerText()).trim();
  await page.context().close();
  return unit;
}

/** Done: KIP gives the admin's profile back, and shows the templates again, where the edit started. */
async function doneEditing(page: Page, name: string): Promise<void> {
  await action(page, 'done-editing').click();
  await page.waitForURL(/#\/options\/configurations\?view=templates$/);
  await expect(templateBanner(page)).toHaveCount(0);
  await expect(configurationRow(page, name)).toBeVisible();
}

test('CF-A3 CF-A1 a new template is edited in place of the profile and saved in Global; Done gives the profile back, on the templates', async ({ page }) => {
  await signInAsTestUser(page, 'templates-a1', 'admin');
  const name = `Helm ${Date.now()}`;

  const { before, chosen } = await editNewTemplate(page, name);
  await expect(templateBanner(page)).toBeVisible();
  expect(await admin.templateNames()).toContain(name);

  await doneEditing(page, name);
  await expect(await speedUnit(page)).toHaveText(before);

  // Edited again: what was saved into the template, read from Global.
  await openConfigurations(page, 'templates');
  await chooseEntryAction(page, name, 'edit');
  await opensFirstDashboard(page);
  await expect(templateBanner(page)).toContainText(name);
  await expect(await speedUnit(page)).toHaveText(chosen);
  await doneEditing(page, name);
});

test('CF-A6 a newcomer starts from the default template; removed, newcomers start from KIP\'s blank configuration', async ({ page, browser }) => {
  await signInAsTestUser(page, 'templates-a6', 'admin');
  const name = `Fleet ${Date.now()}`;
  try {
    const { before, chosen } = await editNewTemplate(page, name);
    await doneEditing(page, name);
    await chooseEntryAction(page, name, 'set-default');
    await expect(configurationRow(page, name)).toContainText('Default template');

    expect(await newcomerSpeedUnit(browser, 'newcomer')).toBe(chosen);

    await chooseEntryAction(page, name, 'remove-default');
    await expect(configurationRow(page, name)).not.toContainText('Default template');

    expect(await newcomerSpeedUnit(browser, 'later')).toBe(before);
  } finally {
    // Newcomers of the other tests start from KIP's blank configuration.
    await admin.removeDefaultTemplate();
  }
});

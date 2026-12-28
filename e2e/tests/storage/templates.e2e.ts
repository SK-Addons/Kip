import { expect, test, type Page } from '@playwright/test';
import {
  action, changeSpeedUnit, chooseEntryAction, configurationRow, newConfiguration, openConfigurations, opensFirstDashboard,
  signInAsNewUser, speedUnit, templateBanner
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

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
async function signInAsTestUser(page: Page, role: string, permissions: 'readwrite' | 'admin'): Promise<void> {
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

/** Done, from another page than the first dashboard: KIP shows the admin's profile again, on its first dashboard. */
async function doneEditing(page: Page): Promise<void> {
  await action(page, 'done-editing').click();
  await opensFirstDashboard(page);
  await expect(templateBanner(page)).toHaveCount(0);
}

test('CF-A3 CF-A1 a new template is edited in place of the profile and saved in Global; Done gives the profile back', async ({ page }) => {
  await signInAsTestUser(page, 'templates-a1', 'admin');
  const name = `Helm ${Date.now()}`;

  const { before, chosen } = await editNewTemplate(page, name);
  await expect(templateBanner(page)).toBeVisible();
  expect(await admin.templateNames()).toContain(name);

  await doneEditing(page);
  await expect(await speedUnit(page)).toHaveText(before);

  // Edited again: what was saved into the template, read from Global.
  await openConfigurations(page, 'templates');
  await chooseEntryAction(page, name, 'edit');
  await opensFirstDashboard(page);
  await expect(templateBanner(page)).toContainText(name);
  await expect(await speedUnit(page)).toHaveText(chosen);
  await doneEditing(page);
});

test('CF-A6 a newcomer starts from the default template; removed, newcomers start from KIP\'s blank configuration', async ({ page, browser }) => {
  await signInAsTestUser(page, 'templates-a6', 'admin');
  const name = `Fleet ${Date.now()}`;
  try {
    const { before, chosen } = await editNewTemplate(page, name);
    await doneEditing(page);

    await openConfigurations(page, 'templates');
    await chooseEntryAction(page, name, 'set-default');
    await expect(configurationRow(page, name)).toContainText('Default template');

    const newcomer = await (await browser.newContext()).newPage();
    await signInAsTestUser(newcomer, 'newcomer', 'readwrite');
    await expect(await speedUnit(newcomer)).toHaveText(chosen);
    await newcomer.context().close();

    await chooseEntryAction(page, name, 'remove-default');
    await expect(configurationRow(page, name)).not.toContainText('Default template');

    const later = await (await browser.newContext()).newPage();
    await signInAsTestUser(later, 'later', 'readwrite');
    await expect(await speedUnit(later)).toHaveText(before);
    await later.context().close();
  } finally {
    // Newcomers of the other tests start from KIP's blank configuration.
    await admin.removeDefaultTemplate();
  }
});

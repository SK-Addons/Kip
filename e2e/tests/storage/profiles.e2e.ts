import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import {
  action, changeSpeedUnit, chooseEntryAction, configurationRow, countLoads, newConfiguration, openConfigurations, openKip,
  opensDashboard, opensFirstDashboard, shownConfiguration, signIn, speedUnit, toast
} from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The profiles of a signed-in user, in Options › Configurations (profiles-scenarios.md): each operation is saved on the
// server when it is done. The bench refuses anonymous read (M2−); the account crew is kept for tests that change a
// user's configuration, and the names carry the test's time, since the server keeps what earlier tests did.

let admin: SignalKAdmin;
test.beforeEach(async () => { admin = await SignalKAdmin.signIn(); });
test.afterEach(async () => { await admin.dispose(); });

/** Signs in as crew, then opens the Configurations tab. */
async function openCrewProfiles(page: Page): Promise<string> {
  await openKip(page);
  await opensDashboard(page, () => signIn(page, bench.users.crew));
  await openConfigurations(page);
  return (await shownConfiguration(page).innerText()).trim();
}

/** The names of crew's profiles on the server, and the one open. */
async function crewProfiles(): Promise<{ names: string[]; open: string | undefined }> {
  const file = await admin.profilesFileOf(bench.users.crew);
  const profiles = file.profiles ?? {};
  return { names: Object.values(profiles).map(({ name }) => name), open: file.activeProfile && profiles[file.activeProfile]?.name };
}

test('CF-B3 CF-B4 CF-P2 a new profile opens and stays open after a reload; opening the other shows its settings again', async ({ page }) => {
  const first = await openCrewProfiles(page);
  const second = `Second ${Date.now()}`;

  await newConfiguration(page, second);
  const { before, chosen } = await changeSpeedUnit(page);
  expect((await crewProfiles()).open).toBe(second);

  await page.reload();
  await expect(await speedUnit(page)).toHaveText(chosen);

  const loads = countLoads(page);
  await openConfigurations(page);
  await expect(shownConfiguration(page)).toHaveText(second);
  await chooseEntryAction(page, first, 'open');
  await opensFirstDashboard(page);
  await expect(await speedUnit(page)).toHaveText(before);
  expect(loads()).toBe(0);
  expect((await crewProfiles()).open).toBe(first);

  await openConfigurations(page);
  await chooseEntryAction(page, second, 'delete');
  await action(page, 'submit').click();
  await expect(configurationRow(page, second)).toHaveCount(0);
  expect((await crewProfiles()).names).not.toContain(second);
});

test('CF-B2 duplicate adds a copy without opening it; rename and delete change the list on the server', async ({ page }) => {
  const first = await openCrewProfiles(page);
  const renamed = `Renamed ${Date.now()}`;

  await chooseEntryAction(page, first, 'duplicate');
  await expect(configurationRow(page, `${first} copy`)).toBeVisible();
  await expect(shownConfiguration(page)).toHaveText(first);

  await chooseEntryAction(page, `${first} copy`, 'rename');
  await page.locator('[formcontrolname="name"]').fill(renamed);
  await action(page, 'submit').click();
  await expect(configurationRow(page, renamed)).toBeVisible();
  expect((await crewProfiles()).names).toEqual(expect.arrayContaining([first, renamed]));

  await chooseEntryAction(page, renamed, 'delete');
  await action(page, 'submit').click();
  await expect(configurationRow(page, renamed)).toHaveCount(0);
  expect((await crewProfiles()).names).not.toContain(renamed);
});

test('CF-B6 CF-B5 a downloaded profile uploads again beside it, under a free name, and opens; a file that is not KIP\'s is refused', async ({ page }) => {
  const first = await openCrewProfiles(page);
  const picker = page.locator('configurations-tab input[type="file"]');

  const downloading = page.waitForEvent('download');
  await chooseEntryAction(page, first, 'download');
  const downloaded = await downloading;
  expect(downloaded.suggestedFilename()).toBe(`${first}.json`);

  // A name in use: Keep both, the dialog's default button.
  await picker.setInputFiles({ name: downloaded.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await downloaded.path()) });
  await expect(page.locator('[formcontrolname="name"]')).toHaveValue(first);
  await action(page, 'submit').click();
  await opensFirstDashboard(page);
  expect((await crewProfiles()).open).toBe(`${first} 2`);

  await openConfigurations(page);
  await expect(shownConfiguration(page)).toHaveText(`${first} 2`);
  const names = (await crewProfiles()).names;
  await picker.setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"notes":"not KIP"}') });
  await expect(page.getByRole('dialog')).toContainText('This file is not a KIP configuration.');
  await action(page, 'submit').click();
  expect((await crewProfiles()).names).toEqual(names);

  await chooseEntryAction(page, first, 'open');
  await expect(toast(page, `“${first}” opened.`)).toBeVisible();
  await opensFirstDashboard(page);
  await openConfigurations(page);
  await chooseEntryAction(page, `${first} 2`, 'delete');
  await action(page, 'submit').click();
  await expect(configurationRow(page, `${first} 2`)).toHaveCount(0);
});

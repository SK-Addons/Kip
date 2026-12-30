import { expect, test } from '@playwright/test';
import { configurationRow, openConfigurations, openKip, opensDashboard, optionSwitch, signIn } from '../../support/kip';
import { SignalKAdmin } from '../../support/signalk-admin';

// The first start after an update from KIP 3 or 4 (CF-U1, E9): the older files are read, upgraded into profiles and
// templates, and left as they were. The test signs in as an admin of its own, so that its older file is its alone;
// Global's configuration carries the test's time in its name. The bench refuses anonymous read (M2−).

/** A configuration as KIP 4 saved it. */
const kip4 = (dashboard: string, app: object = {}) => ({
  app: { configVersion: 11, ...app },
  theme: { themeName: '' },
  dashboards: [{ id: 'd-0', name: dashboard, configuration: [] }]
});

/** All the sounds of KIP 4 turned off, and Emergency too. */
const SILENT = { notificationConfig: { disableNotifications: false, sound: { disableSound: true, muteAlert: false, muteWarn: true, muteAlarm: false, muteEmergency: true } } };

test('CF-U1 an admin\'s KIP 4 configurations become profiles, Global\'s become templates, and the older files stay', async ({ page }) => {
  const admin = await SignalKAdmin.signIn();
  const username = `e2e-upgrade-${Date.now()}`;
  const shared = `Fleet-${Date.now()}`;
  await admin.addUser(username, 'admin');
  await admin.saveOlderConfigurations(username, { default: kip4('Main', SILENT), Helm: kip4('Helm') });
  await admin.addOlderGlobalConfiguration(shared, kip4('Fleet'));
  try {
    await openKip(page);
    await opensDashboard(page, async () => {
      await signIn(page, username);
      await page.locator('dialog-choice', { hasText: 'Old Configuration Found' }).locator('[data-action="primary"]').click();
      await page.locator('dialog-choice', { hasText: 'Old Templates Found' }).locator('[data-action="primary"]').click();
    });

    // The one in use is the open profile, "My profile"; the others keep their names. The dashboard shows under the
    // upgrade's progress, which saves the templates first, then the profiles.
    const saved = async () => {
      const { names, open } = await admin.profilesOf(username);
      return { names: names.sort(), open };
    };
    await expect.poll(saved, { timeout: 30_000 }).toEqual({ names: ['Helm', 'My profile'], open: 'My profile' });
    expect(await admin.templateNames()).toContain(shared);
    expect(await admin.olderConfigurationNamesOf(username)).toEqual(['default', 'Helm']);

    await openConfigurations(page);
    await expect(configurationRow(page, 'Helm')).toBeVisible();
    await openConfigurations(page, 'templates');
    await expect(configurationRow(page, shared)).toBeVisible();

    // The sounds stay off, but the emergencies show and sound, whatever was saved.
    await openKip(page, 'options/alerts');
    for (const name of ['Alert', 'Warn', 'Alarm', 'Mute sound effects']) await expect(optionSwitch(page, name)).toBeChecked();
    for (const name of ['Disable emergencies', 'Mute emergency sounds']) await expect(optionSwitch(page, name)).not.toBeChecked();
  } finally {
    await admin.removeOlderGlobalConfiguration(shared);
    await admin.deleteUser(username);
    await admin.dispose();
  }
});

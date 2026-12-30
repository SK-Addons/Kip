import { expect, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { openDashboard, savedProfile } from '../../support/dashboards';
import { openKip, optionSwitch } from '../../support/kip';
import { cardOf, floatingButton, openBoat, openPanel, panel, test } from '../../support/notifications';

// Options › Alerts & Sounds: the emergencies, the notifications and KIP's own sounds, each apart from the others. The
// rules are in src/app/core/notifications/notifications-scenarios.md, section 2.
test.use({ baseURL: bench.servers.securityOff });

const HOT = { state: 'alarm', message: 'Engine hot' } as const;
const FIRE = { state: 'emergency', message: 'Smoke in the galley' } as const;

/** Presses switches of the options, then goes back to the dashboard. KIP does not reload: what is active stays known. */
async function press(page: Page, ...names: string[]): Promise<void> {
  await openKip(page, 'options/alerts');
  for (const name of names) await optionSwitch(page, name).click();
  await openDashboard(page);
}

/** The alarm sounds the page loads: each one loads as it starts for the first time. */
function soundsOf(page: Page): string[] {
  const sounds: string[] = [];
  page.on('request', request => {
    const sound = /assets\/(alert|warn|alarm|emergency)\.mp3/.exec(request.url())?.[1];
    if (sound) sounds.push(sound);
  });
  return sounds;
}

test('NT-1 with the notifications disabled, an emergency still shows and sounds', async ({ page, signals }) => {
  const sounds = soundsOf(page);
  await openBoat(page);
  await press(page, 'Disable notifications');
  await signals.raise('propulsion.port', HOT);
  await signals.raise('fire', FIRE);
  await expect(floatingButton(page)).toHaveAccessibleName('Open the notifications. 1 active, highest level emergency');
  await expect.poll(() => sounds).toEqual(['emergency']);
  await openPanel(page);
  await expect(cardOf(page, 'Smoke in the galley')).toBeVisible();
  await expect(cardOf(page, 'Engine hot')).toHaveCount(0);
});

test('NT-1 with the emergencies disabled, the notifications stay; enabled again, the emergency is back at once', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('propulsion.port', HOT);
  await signals.raise('fire', FIRE);
  await expect(floatingButton(page)).toHaveAccessibleName(/2 active, highest level emergency$/);
  await press(page, 'Disable emergencies');
  await expect(floatingButton(page)).toHaveAccessibleName('Open the notifications. 1 active, highest level alarm');
  await press(page, 'Disable emergencies');
  await expect(floatingButton(page)).toHaveAccessibleName(/2 active, highest level emergency$/);
});

test('NT-7 with everything else muted, an emergency sounds', async ({ page, signals }) => {
  const sounds = soundsOf(page);
  await openBoat(page);
  await press(page, 'Alert', 'Warn', 'Alarm', 'Mute sound effects');
  await signals.raise('propulsion.port', HOT);
  await expect(floatingButton(page)).toHaveAccessibleName(/highest level alarm$/);
  await signals.raise('fire', FIRE);
  await expect.poll(() => sounds).toEqual(['emergency']);
});

test('NT-7 muted, an emergency shows, and KIP says that it is silent', async ({ page, signals }) => {
  const sounds = soundsOf(page);
  await openBoat(page);
  await press(page, 'Mute emergency sounds');
  await signals.raise('fire', FIRE);
  await expect(floatingButton(page)).toHaveAccessibleName(/\. Emergency sounds are muted$/);
  await openPanel(page);
  await expect(panel(page)).toContainText('Emergency sounds are muted in the options');
  await signals.raise('propulsion.port', HOT);
  await expect.poll(() => sounds).toEqual(['alarm']);
});

test('everything is on at first, and a section greys only its own switches', async ({ page }) => {
  await openBoat(page);
  await openKip(page, 'options/alerts');
  const switches = page.locator('notifications-tab').getByRole('switch');
  await expect(switches).toHaveCount(7);
  await expect(page.locator('notifications-tab').getByRole('switch', { checked: true })).toHaveCount(0);
  await optionSwitch(page, 'Disable notifications').click();
  for (const name of ['Alert', 'Warn', 'Alarm']) await expect(optionSwitch(page, name)).toBeDisabled();
  await expect(optionSwitch(page, 'Mute emergency sounds')).toBeEnabled();
  await expect(optionSwitch(page, 'Mute sound effects')).toBeEnabled();
  await expect.poll(async () => (await savedProfile(page)).app['notificationConfig']).toMatchObject({ disableNotifications: true, disableEmergencies: false });
});

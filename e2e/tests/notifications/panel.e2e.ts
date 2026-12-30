import { expect } from '@playwright/test';
import { bench } from '../../support/bench';
import { cancelEdit, startEdit } from '../../support/dashboards';
import { openKip, opensDashboard, signIn } from '../../support/kip';
import { cardOf, factOf, floatingButton, openBoat, openPanel, panel, test } from '../../support/notifications';

// The notifications panel and the floating button, against what a real server does with the notifications it keeps: its
// status, its methods, its answers. The rules are in src/app/core/notifications/notifications-scenarios.md.
test.use({ baseURL: bench.servers.securityOff });

const HERON = 'vessels.urn:mrn:imo:mmsi:316000002';

test('NT-9 the button shows the most severe alert and how many there are, on a dashboard out of edit mode only', async ({ page, signals }) => {
  await openBoat(page);
  await expect(floatingButton(page)).toHaveCount(0);
  await signals.raise('tanks.water', { state: 'warn', message: 'Water low' });
  await expect(floatingButton(page)).toHaveAccessibleName('Open the notifications. 1 active, highest level warn');
  await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
  await expect(floatingButton(page)).toHaveAccessibleName('Open the notifications. 2 active, highest level alarm');

  await startEdit(page);
  await expect(floatingButton(page)).toHaveCount(0);
  await cancelEdit(page);
  await expect(floatingButton(page)).toBeVisible();
  await openKip(page, 'options/units');
  await expect(floatingButton(page)).toHaveCount(0);
});

test('NT-6 an acknowledged alarm stays, says so, and takes its acknowledgement back when it gets worse', async ({ page, signals }) => {
  await openBoat(page);
  signals.notify('propulsion.port', { state: 'warn', message: 'Engine warm' });
  await openPanel(page);
  const card = cardOf(page, 'Engine');
  await card.getByRole('button', { name: 'Acknowledge: Engine warm' }).click();
  await expect(card.getByRole('button', { name: 'Acknowledged: Engine warm' })).toBeDisabled();
  await expect(card.getByRole('button', { name: /^Silence/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(floatingButton(page)).toHaveAccessibleName(/highest level warn, acknowledged$/);

  signals.notify('propulsion.port', { state: 'alarm', message: 'Engine hot' });
  await expect(floatingButton(page)).toHaveAccessibleName(/highest level alarm$/);
});

test('NT-6 Silence all silences our boat only, and Clear takes a notification away', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
  await signals.raise('tanks.bilge', { state: 'warn', message: 'Bilge high', location: 'Engine room' });
  signals.notify('steering', { state: 'alarm', message: 'Rudder stuck' }, HERON);
  await openPanel(page);
  await expect(cardOf(page, 'Rudder stuck')).toBeVisible();

  await panel(page).getByRole('button', { name: 'Silence all' }).click();
  await expect(cardOf(page, 'Engine hot').getByRole('button', { name: 'Silenced: Engine hot' })).toBeDisabled();
  await expect(cardOf(page, 'Bilge high').getByRole('button', { name: 'Silenced: Bilge high' })).toBeDisabled();
  await expect(cardOf(page, 'Rudder stuck').getByRole('button', { name: /^Silence/ })).toHaveCount(0);

  await cardOf(page, 'Bilge high').getByRole('button', { name: 'Clear: Bilge high' }).click();
  await expect(cardOf(page, 'Bilge high')).toHaveCount(0);
});

test('NT-4 a large card adds the value, the alarm itself and the AIS data of another vessel', async ({ page, signals }) => {
  await openBoat(page);
  signals.send('vessels.self', { 'electrical.batteries.house.voltage': 11.6 });
  signals.notify('electrical.batteries.house.voltage', { state: 'alarm', message: 'Battery low' });
  signals.notify('steering', { state: 'warn', message: 'Rudder stuck' }, HERON);
  await openPanel(page);
  await expect(cardOf(page, 'Rudder stuck')).toContainText('MMSI 316 000 002');
  signals.send(HERON, { '': { name: 'Blue Heron', mmsi: '316000002' }, 'navigation.speedOverGround': 1 });

  await cardOf(page, 'Battery low').getByRole('button', { name: 'Details: Battery low' }).click();
  await expect(cardOf(page, 'Battery low')).toContainText(/11\.6/);
  await expect(factOf(cardOf(page, 'Battery low'), 'Method')).toHaveText('Visual, sound');
  await expect(cardOf(page, 'Rudder stuck')).toContainText('Blue Heron');
  await expect(factOf(cardOf(page, 'Rudder stuck'), 'MMSI')).toHaveText('316 000 002');

  await cardOf(page, 'Battery low').getByRole('button', { name: 'Fewer details: Battery low' }).click();
  await expect(factOf(cardOf(page, 'Battery low'), 'Method')).toHaveCount(0);
});

test('NT-7 a new emergency ends a Snooze, but not Sound off; the button says that the sound is cut', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
  await openPanel(page);
  await panel(page).getByRole('button', { name: /^Snooze/ }).click();
  await expect(panel(page).getByRole('button', { name: /^Resume/ })).toBeVisible();
  await signals.raise('fire', { state: 'emergency', message: 'Fire in the galley' });
  await expect(panel(page).getByRole('button', { name: /^Snooze/ })).toBeVisible();

  await panel(page).getByRole('button', { name: 'Sound off' }).click();
  await signals.raise('flooding', { state: 'emergency', message: 'Water in the bow' });
  await expect(cardOf(page, 'Flooding')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Sound on' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(floatingButton(page)).toHaveAccessibleName(/\. Sound off$/);
});

test('turned off in the settings, no notification shows', async ({ page, signals }) => {
  // The page receives the alarm all the same.
  const arrived = page.waitForEvent('websocket').then(socket => socket.waitForEvent('framereceived', ({ payload }) => String(payload).includes('Engine hot')));
  await openBoat(page, { notificationConfig: { disableNotifications: true, menuGrouping: true, security: { disableSecurity: true }, devices: { disableDevices: false, showNormalState: false, showNominalState: false }, sound: { disableSound: false, muteNormal: true, muteNominal: true, muteAlert: true, muteWarn: true, muteAlarm: false, muteEmergency: false } } });
  await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
  await arrived;
  await expect(panel(page)).toContainText('Notifications disabled');
  await expect(floatingButton(page)).toHaveCount(0);
});

test.describe('on a phone held upright', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('NT-5 NT-6 a card opens in place, one at a time, and the X closes the panel', async ({ page, signals }) => {
    await openBoat(page);
    await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
    await signals.raise('tanks.bilge', { state: 'warn', message: 'Bilge high' });
    await openPanel(page);
    await cardOf(page, 'Engine hot').getByRole('button', { name: /^Details/ }).click();
    await expect(factOf(cardOf(page, 'Engine hot'), 'Triggered')).toBeVisible();
    await cardOf(page, 'Bilge high').getByRole('button', { name: /^Details/ }).click();
    await expect(factOf(cardOf(page, 'Bilge high'), 'Triggered')).toBeVisible();
    await expect(factOf(cardOf(page, 'Engine hot'), 'Triggered')).toHaveCount(0);

    await panel(page).getByRole('button', { name: 'Close' }).click();
    await expect(floatingButton(page)).toBeVisible();
  });
});

test.describe('for a user who can only read', () => {
  test.use({ baseURL: bench.servers.noAnonymousRead, raisedBy: bench.users.readWrite });

  test('NT-6 the actions are disabled, but not what only concerns this device', async ({ page, signals }) => {
    await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
    await openKip(page);
    await opensDashboard(page, () => signIn(page, bench.users.readOnly));
    await openPanel(page);
    const card = cardOf(page, 'Engine hot');
    for (const name of ['Clear', 'Silence', 'Acknowledge']) await expect(card.getByRole('button', { name: `${name}: Engine hot` })).toBeDisabled();
    await expect(card.getByRole('button', { name: /^Details/ })).toBeEnabled();
    await expect(panel(page).getByRole('button', { name: 'Sound off' })).toBeEnabled();
  });
});

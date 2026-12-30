import { expect, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { cardOf, factOf, floatingButton, openBoat, openPanel, panel, test } from '../../support/notifications';

// The emergencies: our boat's, another vessel's and a beacon's, with what KIP works out from the live data. The rules are in
// src/app/core/notifications/notifications-scenarios.md.
test.use({ baseURL: bench.servers.securityOff });

const STAR = 'vessels.urn:mrn:imo:mmsi:316000001';
/** Where the other vessels and the beacons are. */
const NEAR = { latitude: 37.9, longitude: 23.4 };
const POSITION = /\d{2}° \d{2}\.\d{2}' [NS]\s*\d{3}° \d{2}\.\d{2}' [EW]/;

/** Opens the panel, and gives the card that shows a text. */
const openOn = async (page: Page, text: string) => {
  await openPanel(page);
  const card = cardOf(page, text);
  await expect(card).toBeVisible();
  return card;
};

test('NT-1 NT-5 NT-9 an emergency comes first, and stays above an alarm once its alarm is stopped', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('propulsion.port', { state: 'alarm', message: 'Engine hot' });
  await signals.raise('fire', { state: 'emergency', message: 'Smoke in the galley' });
  const fire = await openOn(page, 'Smoke in the galley');
  await expect(panel(page).getByRole('article').first()).toContainText('Fire');

  await fire.getByRole('button', { name: 'Stop alarm: Fire' }).click();
  await expect(fire.getByRole('button', { name: 'Alarm stopped: Fire' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(floatingButton(page)).toHaveAccessibleName('Open the notifications. 2 active, highest level emergency, acknowledged');
});

test('NT-3 our boat: what to read out at the first call, then what changes', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('fire', { state: 'emergency', message: 'Smoke', location: 'Galley' });
  const fire = await openOn(page, 'Fire');
  await expect(factOf(fire, 'Position')).toHaveText(POSITION);
  await expect(factOf(fire, 'Since')).toHaveText(/^\d\d:\d\d UTC$/);
  await expect(factOf(fire, 'Where')).toHaveText('Galley');
  await expect(factOf(fire, 'Message')).toHaveText('Smoke');

  await fire.getByRole('button', { name: 'Details: Fire' }).click();
  await expect(factOf(fire, 'Position')).toHaveCount(0);
  await expect(fire.locator('.position')).toContainText(POSITION);
  await expect(fire).toContainText('Galley · Smoke');
});

test('NT-6 clearing an emergency asks first', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('fire', { state: 'emergency', message: 'Smoke' });
  const fire = await openOn(page, 'Fire');
  await fire.getByRole('button', { name: 'Clear: Fire' }).click();
  await fire.getByRole('button', { name: 'Cancel' }).click();
  await fire.getByRole('button', { name: 'Clear: Fire' }).click();
  await fire.getByRole('button', { name: 'Confirm: clear Fire' }).click();
  await expect(fire).toHaveCount(0);
});

test('NT-3 a man overboard of our boat keeps the place of the call, with the way back', async ({ page, signals }) => {
  test.setTimeout(90_000);
  await openBoat(page);
  await signals.manOverboard();
  const mob = await openOn(page, 'Man overboard');
  const place = factOf(mob, 'Last known');
  await expect(place).toHaveText(POSITION);
  const atCall = await place.innerText();
  await expect(mob.locator('.figures')).toContainText('Bearing');
  await expect(mob.locator('.figures')).toContainText('Distance');
  await expect(factOf(mob, 'Position')).toHaveCount(0);
  // The boat sails on: the distance changes, the place does not.
  const distance = mob.locator('.figure', { hasText: 'Distance' });
  await expect(distance).not.toHaveText(await distance.innerText(), { useInnerText: true, timeout: 40_000 });
  expect(await place.innerText()).toBe(atCall);
});

test('NT-2 another vessel: the essentials, then the detail with the wide panel', async ({ page, signals }) => {
  await openBoat(page);
  signals.notify('sinking', { state: 'emergency', message: 'Sinking' }, STAR);
  await openPanel(page);
  await expect(cardOf(page, 'MMSI 316 000 001')).toBeVisible();
  signals.send(STAR, { '': { name: 'Northern Star' }, 'navigation.position': NEAR });
  const star = cardOf(page, 'Northern Star');
  await expect(star).toContainText('Sinking');
  await expect(star.locator('.figures')).toContainText(/Bearing\s*\d{3}/);
  await expect(factOf(star, 'MMSI')).toHaveCount(0);
  await expect(star).toContainText('Position, < 1 min ago');
  // A plugin raised it: Signal K does not let the user clear it.
  await expect(star.getByRole('button', { name: /^Clear/ })).toHaveCount(0);

  await star.getByRole('button', { name: 'Details: Northern Star, Sinking' }).click();
  await expect(factOf(star, 'MMSI')).toHaveText('316 000 001');
  await expect(factOf(star, 'Position')).toHaveText(/37° 54\.00' N\s*023° 24\.00' E\s*< 1 min ago/);

  // It moves: the card follows.
  signals.send(STAR, { 'navigation.position': { latitude: 37.8, longitude: 23.4 } });
  await expect(factOf(star, 'Position')).toHaveText(/37° 48\.00' N/);
  // The AIS lost it: its last position stays, and says so.
  signals.send(STAR, { 'sensors.ais.status': 'lost' });
  await expect(factOf(star, 'Last known')).toHaveText(/37° 48\.00' N.*ago$/s);
});

test('NT-3 the card is complete at once, without an AIS Radar, with what came before the emergency', async ({ page, signals }) => {
  const heron = 'vessels.urn:mrn:imo:mmsi:316000004';
  signals.send(heron, { '': { name: 'Grey Heron', mmsi: '316000004' }, 'navigation.position': NEAR });
  await openBoat(page);
  signals.notify('sinking', { state: 'emergency', message: 'Sinking' }, heron);
  await openPanel(page);
  const card = cardOf(page, 'Grey Heron');
  await expect(card.locator('.figures')).toContainText(/Bearing\s*\d{3}/);
  await expect(card.locator('.figures')).toContainText('Distance');
});

test('NT-8 a silent vessel that nobody says lost shows how old its position is', async ({ page, signals }) => {
  const tern = 'vessels.urn:mrn:imo:mmsi:316000005';
  await openBoat(page);
  signals.send(tern, { '': { name: 'Arctic Tern' }, 'navigation.position': NEAR }, 40);
  signals.notify('fire', { state: 'emergency', message: 'Fire' }, tern);
  await openPanel(page);
  const card = cardOf(page, 'Arctic Tern');
  await expect(card).toContainText(/Position, 4[01] min ago/);
  await card.getByRole('button', { name: /^Details/ }).click();
  await expect(factOf(card, 'Position')).toHaveText(/37° 54\.00' N.*4[01] min ago$/s);
  await expect(factOf(card, 'Last known')).toHaveCount(0);
});

test('NT-3 a beacon has its own position; an EPIRB is not called a man overboard', async ({ page, signals }) => {
  await openBoat(page);
  for (const [mmsi, message] of [['972123456', 'MOB beacon detected'], ['974123456', 'EPIRB detected']]) {
    signals.notify(`mob.${mmsi}`, { state: 'emergency', message });
  }
  const mob = await openOn(page, '972 123 456');
  for (const mmsi of ['972123456', '974123456']) signals.send(`vessels.urn:mrn:imo:mmsi:${mmsi}`, { 'navigation.position': NEAR });
  await expect(mob).toContainText('AIS beacon');
  await expect(mob).toContainText('Man overboard');
  await expect(factOf(mob, 'Position')).toHaveText(/37° 54\.00' N/);
  const epirb = cardOf(page, '974 123 456');
  await expect(epirb).toContainText('EPIRB detected');
  await expect(epirb).not.toContainText('Man overboard');
});

test('NT-5 the emergencies stay in place in the wide panel while the list scrolls', async ({ page, signals }) => {
  await openBoat(page);
  await signals.raise('fire', { state: 'emergency', message: 'Smoke' });
  for (let tank = 1; tank <= 8; tank++) await signals.raise(`tanks.${tank}`, { state: 'warn', message: `Tank ${tank} low` });
  const fire = await openOn(page, 'Fire');
  await fire.getByRole('button', { name: 'Details: Fire' }).click();
  await cardOf(page, 'Tank 8 low').scrollIntoViewIfNeeded();
  await expect(cardOf(page, 'Tank 8 low')).toBeInViewport();
  await expect(fire).toBeInViewport({ ratio: 1 });
});

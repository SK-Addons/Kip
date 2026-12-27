import { expect, test, type Locator, type Page } from '@playwright/test';
import { bench } from '../../support/bench';
import { card, openDashboard, openOptions, saveDashboard, savedConfig, seed, startEdit, widget } from '../../support/dashboards';

// The options of a widget, the mechanics more than each widget: adding one, Save and its errors, values kept while
// hidden, a list of items and the dialog on a phone. A Numeric and a Switch Panel stand for every widget. As every
// dashboards test, against a server whose security is off, the configuration in the browser.
test.use({ baseURL: bench.servers.securityOff });

const SOG = 'self.navigation.speedOverGround';
/** A mouse holds the pointer this long for a press (500ms), with a margin. */
const PRESS_MS = 700;

const numeric = widget('speed', 'widget-numeric', { x: 0, y: 0, w: 6, h: 6 }, {
  title: 'Speed', showMiniChart: true, yScaleMin: 0, yScaleMax: 10,
  paths: { numericPath: { path: SOG, source: 'default', convertUnitTo: 'knots', sampleTime: 500 } }
});

const control = (id: string, label: string) =>
  ({ id, label, type: 'toggle', color: 'contrast', numeric: false, path: { path: null, source: 'default', sampleTime: 500 } });

const switches = widget('switches', 'widget-boolean-switch', { x: 6, y: 0, w: 6, h: 8 }, {
  title: 'Switches', controls: [control('pump', 'Pump'), control('light', 'Light')]
});

const dashboards = [{ id: 'main', name: 'Main', icon: 'dashboard-dashboard', collapseSplitShell: false, configuration: [numeric, switches] }];

/** Opens the dashboard, in edit mode. */
async function editDashboard(page: Page): Promise<void> {
  await seed(page, dashboards);
  await openDashboard(page);
  await startEdit(page);
  // The widget's code is loaded, and with it its defaults: the seeded config is a short one.
  await expect(card(page, 'speed').locator('widget-numeric')).toBeVisible();
}

/** A press on an empty part of the dashboard, right of the seeded widgets and above the edit bar, opens Add Widget. */
async function openAddWidget(page: Page): Promise<Locator> {
  const grid = (await page.locator('gridstack').first().boundingBox())!;
  const height = Math.min(grid.height, page.viewportSize()!.height - grid.y);
  await page.mouse.move(grid.x + grid.width * 0.75, grid.y + height * 0.4);
  await page.mouse.down();
  await page.waitForTimeout(PRESS_MS);
  await page.mouse.up();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Add Widget' })).toBeVisible();
  return dialog;
}

/** The names of the widgets Add Widget shows. */
const cardNames = (dialog: Locator) => dialog.locator('widget-list-card .name').allTextContents();

/** The titles of a list's items, in their order. */
const itemTitles = (dialog: Locator) => dialog.getByRole('listitem').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));

test('a widget\'s options are saved with the dashboard', async ({ page }) => {
  await editDashboard(page);

  const dialog = await openOptions(page, 'speed');
  await dialog.getByLabel('Title', { exact: true }).fill('Speed over ground');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await saveDashboard(page);

  await expect.poll(async () => (await savedConfig(page, 'speed'))?.['title']).toBe('Speed over ground');
});

test('adds a widget found by search or category, its options in the same dialog', async ({ page }) => {
  await editDashboard(page);
  const dialog = await openAddWidget(page);

  // A search narrows the list; a category too, and a second tap on it shows every widget again.
  await dialog.getByLabel('Search').fill('numeric');
  await expect.poll(() => cardNames(dialog)).toContain('Numeric');
  expect(await cardNames(dialog)).not.toContain('AIS Radar');
  await dialog.getByLabel('Search').fill('');
  const racing = dialog.getByRole('option', { name: 'Racing' });
  await racing.click();
  await expect.poll(() => cardNames(dialog)).not.toContain('Numeric');
  await racing.click();
  await expect.poll(() => cardNames(dialog)).toContain('Numeric');

  // Its options open in the same dialog, on the tab of its paths; the back arrow returns to the list.
  await dialog.getByRole('button', { name: /^Numeric/ }).click();
  await expect(dialog.getByRole('tab', { name: /Data/, selected: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(dialog.getByLabel('Search')).toBeVisible();

  await dialog.getByRole('button', { name: /^Numeric/ }).click();
  await dialog.getByRole('combobox', { name: 'Path' }).fill(SOG);
  await page.getByRole('option', { name: new RegExp(SOG.replaceAll('.', '\\.')) }).first().click();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.grid-stack-item')).toHaveCount(3);
});

test('Save with an error opens its tab, on its field', async ({ page }) => {
  await editDashboard(page);
  const dialog = await openOptions(page, 'speed');

  await dialog.getByRole('tab', { name: /Data/ }).click();
  const path = dialog.getByRole('combobox', { name: 'Path' });
  await path.fill('');
  await dialog.getByRole('tab', { name: /Display/ }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();

  await expect(dialog.getByRole('tab', { name: /Data/, selected: true })).toBeVisible();
  await expect(path).toBeFocused();
});

test('hidden or disabled options keep their values', async ({ page }) => {
  await editDashboard(page);
  let dialog = await openOptions(page, 'speed');

  // A section whose checkbox is off hides its options; they are saved as they were.
  await dialog.getByLabel('Suggested Scale Start').fill('5');
  await dialog.getByRole('checkbox', { name: 'Background Graph' }).uncheck();
  await expect(dialog.getByLabel('Suggested Scale Start')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await saveDashboard(page);
  await expect.poll(async () => savedConfig(page, 'speed')).toMatchObject({ showMiniChart: false, yScaleMin: 5 });

  await startEdit(page);
  dialog = await openOptions(page, 'speed');
  await dialog.getByRole('checkbox', { name: 'Background Graph' }).check();
  await expect(dialog.getByLabel('Suggested Scale Start')).toHaveValue('5');
});

test('a list of items: add, reorder, delete with Undo', async ({ page }) => {
  await editDashboard(page);
  const dialog = await openOptions(page, 'switches');
  await dialog.getByRole('tab', { name: /Controls/ }).click();
  await expect.poll(() => itemTitles(dialog)).toEqual(['Pump', 'Light']);

  // A new item opens on its settings, at the end of the list.
  await dialog.getByRole('button', { name: 'Add control' }).click();
  await dialog.getByLabel('Label', { exact: true }).fill('Fan');
  await expect.poll(() => itemTitles(dialog)).toEqual(['Pump', 'Light', 'Fan']);

  // The open item moves with its arrows.
  await dialog.getByRole('button', { name: 'Move Fan up' }).click();
  await expect.poll(() => itemTitles(dialog)).toEqual(['Pump', 'Fan', 'Light']);

  // Deleted at once; Undo puts it back in its place.
  await dialog.getByRole('button', { name: 'Delete Fan' }).click();
  await expect.poll(() => itemTitles(dialog)).toEqual(['Pump', 'Light']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => itemTitles(dialog)).toEqual(['Pump', 'Fan', 'Light']);
});

test('on a phone, the dialog fills the screen with Save in its top bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await editDashboard(page);
  const dialog = await openOptions(page, 'speed');

  await expect(dialog.getByRole('heading', { name: 'Speed · Options' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  const box = (await dialog.boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([390, 844]);

  // Only the body scrolls: the tabs stay in sight.
  await dialog.locator('.mat-mdc-tab-body-active .mat-mdc-tab-body-content').evaluate(body => body.scrollTo(0, body.scrollHeight));
  await expect(dialog.getByRole('tab', { name: /Display/ })).toBeInViewport();
});

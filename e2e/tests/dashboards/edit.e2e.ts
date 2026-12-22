import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import { bench } from '../../support/bench';
import { openKip } from '../../support/kip';

// Dashboards and their edit, against a server whose security is off (M1): the configuration is in the browser,
// and KIP records history series on the KIP plugin. Each widget kind with its own dataset mechanics is here once:
// a Data Chart (its path), a Numeric with its mini-chart, Wind Trends (two datasets), and a group with a widget
// inside. Series follow the saved dashboards: what KIP asks the plugin to keep shows what it keeps.
test.use({ baseURL: bench.servers.securityOff });

const RECONCILE = '/plugins/kip/series/reconcile';
/** How long a widget is pressed to open its menu (`WIDGET_EDIT_LONG_PRESS_MS`), with a margin. */
const LONG_PRESS_MS = 1_200;

const widget = (id: string, type: string, place: { x: number; y: number; w: number; h: number }, config: object) =>
  ({ id, ...place, component: 'widget-host2', props: { widgetProperties: { type, uuid: id, config } } });

const chart = (id: string, path: string, place: { x: number; y: number; w: number; h: number }) => widget(id, 'widget-data-chart', place, {
  displayName: id, datachartPath: path, datachartSource: 'default', timeScale: 'minute', period: 10, convertUnitTo: 'knots'
});

const numeric = widget('speed', 'widget-numeric', { x: 6, y: 0, w: 6, h: 6 }, {
  displayName: 'Speed', showMiniChart: true,
  paths: { numericPath: { description: 'Numeric Data', path: 'self.navigation.speedOverGround', source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: 'knots', sampleTime: 500 } }
});

const group = {
  id: 'group', x: 18, y: 0, w: 6, h: 12, component: 'group-widget',
  props: { widgetProperties: { type: 'group-widget', uuid: 'group', config: { displayName: 'Group', color: 'contrast' } } },
  subGridOpts: { children: [chart('course', 'self.navigation.courseOverGroundTrue', { x: 0, y: 0, w: 6, h: 6 })] }
};

const seededDashboards = [
  {
    id: 'main', name: 'Main', icon: 'dashboard-dashboard', collapseSplitShell: false,
    configuration: [
      chart('sog', 'self.navigation.speedOverGround', { x: 0, y: 0, w: 6, h: 6 }),
      numeric,
      widget('wind', 'widget-windtrends-chart', { x: 12, y: 0, w: 6, h: 12 }, { timeScale: 'Last 5 Minutes' }),
      group
    ]
  },
  { id: 'second', name: 'Second', icon: 'dashboard-dashboard', collapseSplitShell: false, configuration: [chart('second-chart', 'self.navigation.speedOverGround', { x: 0, y: 0, w: 6, h: 6 })] }
];

/** Gives this browser the dashboards above, once: a reload keeps what the test saved. */
async function seed(page: Page, app: object = {}): Promise<void> {
  await page.addInitScript(({ dashboards, extra }) => {
    if (localStorage.getItem('kip-e2e-seeded')) return;
    localStorage.setItem('kip-e2e-seeded', '1');
    // The dashboard alone, without the chartplotter beside it, unless a test asks for it.
    localStorage.setItem('appConfig', JSON.stringify({ configVersion: 13, splitShellEnabled: false, ...extra }));
    localStorage.setItem('themeConfig', JSON.stringify({ themeName: '' }));
    localStorage.setItem('dashboardsConfig', JSON.stringify(dashboards));
  }, { dashboards: seededDashboards, extra: app });
}

/** The dashboards this browser keeps. */
const saved = (page: Page): Promise<{ id: string; configuration?: { id: string; x?: number; y?: number; props?: { widgetProperties: { config: { displayName?: string } } }; subGridOpts?: { children: { id: string }[] } }[] }[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('dashboardsConfig') ?? 'null'));

const savedIds = async (page: Page, dashboard = 0): Promise<string[]> =>
  ((await saved(page))[dashboard].configuration ?? []).map(({ id }) => id);

/** Records the widgets whose series KIP asks the plugin to keep, at each reconcile. */
function watchSeries(page: Page): { latest: () => string[] } {
  let latest: string[] = [];
  page.on('request', (request: Request) => {
    if (request.method() !== 'POST' || new URL(request.url()).pathname !== RECONCILE) return;
    if (request.frame() !== page.mainFrame()) return;
    const series = request.postDataJSON() as { ownerWidgetUuid: string }[];
    latest = [...new Set(series.map(({ ownerWidgetUuid }) => ownerWidgetUuid))].sort();
  });
  return { latest: () => latest };
}

const card = (page: Page, id: string): Locator => page.locator(`.grid-stack-item[gs-id="${id}"]`).first();

async function openDashboard(page: Page, index = 0): Promise<void> {
  await openKip(page, `dashboard/${index}`);
  await expect(page.locator('.grid-stack-item').first()).toBeVisible();
}

async function startEdit(page: Page): Promise<void> {
  await page.keyboard.press('Control+Shift+E');
  await expect(page.getByRole('button', { name: 'Save the dashboard' })).toBeVisible();
}

/**
 * Presses a widget until its menu opens, then picks an action: a press is held, not a wait for a state. A group is
 * pressed on its handle, the part that moves it.
 */
async function widgetMenu(page: Page, id: string, actionName: string, on: 'widget' | 'group' = 'widget'): Promise<void> {
  const target = on === 'group' ? card(page, id).locator('.group-handle').first() : card(page, id);
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, on === 'group' ? box.y + box.height / 2 : box.y + 15);
  await page.mouse.down();
  await page.waitForTimeout(LONG_PRESS_MS);
  await page.mouse.up();
  await page.getByRole('button', { name: actionName }).click();
  // The menu closes before the next press reaches the dashboard.
  await expect(page.locator('mat-bottom-sheet-container')).toHaveCount(0);
}

/** Drags a widget down, from its top edge, the way a mouse does it. */
async function dragDown(page: Page, id: string, pixels: number): Promise<void> {
  const box = (await card(page, id).boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 10);
  await page.mouse.down();
  for (let moved = 15; moved <= pixels; moved += 15) await page.mouse.move(x, box.y + 10 + moved);
  await page.mouse.up();
}

const save = (page: Page) => page.getByRole('button', { name: 'Save the dashboard' }).click();
const cancel = (page: Page) => page.getByRole('button', { name: 'Cancel the changes' }).click();

test('the series of every widget follow the saved dashboards, group children included', async ({ page }) => {
  await seed(page);
  const series = watchSeries(page);
  await openDashboard(page);

  // The Numeric's own series come with its code, once it is shown.
  await expect.poll(series.latest).toEqual(expect.arrayContaining(['course', 'second-chart', 'sog', 'wind']));
  await expect(card(page, 'speed').locator('minichart')).toBeVisible();
});

test('Cancel brings the dashboard back as it was saved, with its widgets\' series', async ({ page }) => {
  await seed(page);
  const series = watchSeries(page);
  await openDashboard(page);
  await expect.poll(series.latest).toContain('sog');

  await startEdit(page);
  await widgetMenu(page, 'sog', 'Delete');
  await expect(card(page, 'sog')).toHaveCount(0);
  await cancel(page);

  await expect(card(page, 'sog')).toBeVisible();
  expect(await savedIds(page)).toContain('sog');
  expect(series.latest()).toContain('sog');
});

test('Save keeps the edit in one go: a deleted widget, and a deleted group with its widget, lose their series', async ({ page }) => {
  await seed(page);
  const series = watchSeries(page);
  await openDashboard(page);
  await expect.poll(series.latest).toContain('course');

  await startEdit(page);
  await widgetMenu(page, 'wind', 'Delete');
  await widgetMenu(page, 'group', 'Delete', 'group');
  // Nothing is saved before Save.
  expect(await savedIds(page)).toEqual(['sog', 'speed', 'wind', 'group']);
  await save(page);

  await expect.poll(() => savedIds(page)).toEqual(['sog', 'speed']);
  await expect.poll(series.latest).not.toContain('wind');
  expect(series.latest()).not.toContain('course');
  await page.reload();
  await expect(card(page, 'sog')).toBeVisible();
  await expect(card(page, 'wind')).toHaveCount(0);
});

test('a duplicated widget gets its own id and series; a moved widget keeps its place after a reload', async ({ page }) => {
  await seed(page);
  const series = watchSeries(page);
  await openDashboard(page);
  await startEdit(page);

  await dragDown(page, 'speed', 300);
  await widgetMenu(page, 'sog', 'Duplicate');
  await save(page);

  await expect.poll(async () => (await savedIds(page)).length).toBe(5);
  const ids = await savedIds(page);
  const copy = ids.find(id => !['sog', 'speed', 'wind', 'group'].includes(id))!;
  await expect.poll(series.latest).toContain(copy);
  const moved = (await saved(page))[0].configuration!.find(({ id }) => id === 'speed')!;
  expect(moved.y).toBeGreaterThan(0);

  await page.reload();
  await expect(card(page, copy)).toBeVisible();
  await expect.poll(async () => (await saved(page))[0].configuration!.find(({ id }) => id === 'speed')!.y).toBe(moved.y);
});

test('a widget\'s options are saved with the dashboard', async ({ page }) => {
  await seed(page);
  await openDashboard(page);
  await startEdit(page);

  // The widget's code is loaded, and with it its defaults: the seeded config is a short one.
  await expect(card(page, 'sog').locator('canvas').first()).toBeVisible();
  const box = (await card(page, 'sog').boundingBox())!;
  const dialog = page.getByRole('dialog');
  // A double tap opens the options. Before the widget is chosen, the first one may only choose it: then once more.
  await page.mouse.dblclick(box.x + box.width / 2, box.y + 15);
  await dialog.waitFor({ timeout: 3_000 }).catch(() => page.mouse.dblclick(box.x + box.width / 2, box.y + 15));
  await dialog.getByLabel('Widget Label').fill('Speed over ground');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await save(page);

  await expect.poll(async () => (await saved(page))[0].configuration![0].props!.widgetProperties.config.displayName).toBe('Speed over ground');
});

test('changing dashboard and coming back shows each one as saved', async ({ page }) => {
  await seed(page);
  await openDashboard(page, 1);
  await expect(card(page, 'second-chart')).toBeVisible();

  await openKip(page, 'dashboard/0');
  await expect(card(page, 'sog')).toBeVisible();
  await expect(card(page, 'second-chart')).toHaveCount(0);

  await openKip(page, 'dashboard/1');
  await expect(card(page, 'second-chart')).toBeVisible();
});

test('a deleted dashboard goes with its widgets\' series', async ({ page }) => {
  await seed(page);
  const series = watchSeries(page);
  await openDashboard(page);
  await expect.poll(series.latest).toContain('second-chart');

  await openKip(page, 'settings');
  const tile = page.locator('.dashboard-item').nth(1);
  await tile.focus();
  await page.keyboard.press(' ');
  await page.getByRole('button', { name: 'Delete' }).click();

  await expect.poll(async () => (await saved(page)).map(({ id }) => id)).toEqual(['main']);
  await expect.poll(series.latest).not.toContain('second-chart');
});

test('another configuration replaces this one without reloading KIP, and opens its first dashboard', async ({ page }) => {
  await seed(page);
  await openDashboard(page);
  let loads = 0;
  page.on('load', () => loads++);

  await openKip(page, 'options');
  await page.getByRole('tab', { name: 'Configuration' }).click();
  await page.getByRole('button', { name: 'Demo' }).click();

  await page.waitForURL(/#\/(dashboard|chartplotter)\/0$/);
  // The demo's two dashboards, in place of the seeded ones.
  await expect.poll(async () => (await saved(page)).map(({ id }) => id)).not.toContain('main');
  expect(await saved(page)).toHaveLength(2);
  expect(loads).toBe(0);
});

test('the chartplotter panel keeps the width it was given, once saved', async ({ page }) => {
  await seed(page, { splitShellEnabled: true, splitShellWidth: 0.5 });
  await openKip(page, 'chartplotter/0');
  await expect(page.locator('.grid-stack-item').first()).toBeVisible();
  await startEdit(page);

  const handle = page.getByRole('separator', { name: 'Resize Freeboard chartplotter panel' });
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await save(page);

  const width = () => page.evaluate(() => JSON.parse(localStorage.getItem('appConfig') ?? '{}').splitShellWidth as number);
  await expect.poll(width).not.toBe(0.5);
  const kept = await width();
  await page.reload();
  await expect(page.locator('.grid-stack-item').first()).toBeVisible();
  expect(await width()).toBe(kept);
});

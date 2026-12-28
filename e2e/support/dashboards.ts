import { expect, type Locator, type Page } from '@playwright/test';
import { openKip } from './kip';

/** Where a widget sits on the grid, in cells. */
export interface GridPlace { x: number; y: number; w: number; h: number }

/** A saved dashboard as the tests write and read it. */
export interface SavedDashboard {
  id: string;
  configuration?: { id: string; x?: number; y?: number; props?: { widgetProperties: { type?: string; config: Record<string, unknown> } }; subGridOpts?: { children: { id: string }[] } }[];
}

/**
 * A widget as a dashboard saves it.
 *
 * @param id Its id, also its uuid.
 * @param type Its selector, such as `widget-numeric`.
 * @param place Where it sits.
 * @param config Its config: the widget's defaults fill the rest.
 * @returns The saved widget.
 */
export const widget = (id: string, type: string, place: GridPlace, config: object) =>
  ({ id, ...place, component: 'widget-host2', props: { widgetProperties: { type, uuid: id, config } } });

/**
 * Gives this browser some dashboards, once: a reload keeps what the test saved. The dashboard shows alone, without the
 * chartplotter beside it, unless `app` asks for it.
 *
 * @param page The page, before KIP opens.
 * @param dashboards The dashboards.
 * @param app Settings of the configuration, over those of the test.
 */
export async function seed(page: Page, dashboards: object[], app: object = {}): Promise<void> {
  await page.addInitScript(({ list, extra }) => {
    if (localStorage.getItem('kip-e2e-seeded')) return;
    localStorage.setItem('kip-e2e-seeded', '1');
    // One profile, open: this browser's index of its profiles, and the profile under a key of its own.
    localStorage.setItem('kipProfiles', JSON.stringify({ activeProfile: 'p-e2e', ids: ['p-e2e'] }));
    localStorage.setItem('kipProfile:p-e2e', JSON.stringify({
      name: 'My profile', app: { configVersion: 13, splitShellEnabled: false, ...extra }, theme: { themeName: '' }, dashboards: list
    }));
  }, { list: dashboards, extra: app });
}

/**
 * The open profile this browser keeps.
 *
 * @param page The page.
 * @returns Its settings and dashboards.
 */
export const savedProfile = (page: Page): Promise<{ app: Record<string, unknown>; dashboards: SavedDashboard[] }> =>
  page.evaluate(() => {
    const index = JSON.parse(localStorage.getItem('kipProfiles') ?? 'null');
    return JSON.parse(localStorage.getItem(`kipProfile:${index.activeProfile}`) ?? 'null');
  });

/** The dashboards this browser keeps. */
export const saved = async (page: Page): Promise<SavedDashboard[]> => (await savedProfile(page)).dashboards;

/** The config of a widget as this browser keeps it. */
export async function savedConfig(page: Page, id: string, dashboard = 0): Promise<Record<string, unknown> | undefined> {
  return (await saved(page))[dashboard].configuration?.find(widget => widget.id === id)?.props?.widgetProperties.config;
}

/** A widget of the dashboard shown. */
export const card = (page: Page, id: string): Locator => page.locator(`.grid-stack-item[gs-id="${id}"]`).first();

/** Opens a dashboard and waits for its widgets. */
export async function openDashboard(page: Page, index = 0): Promise<void> {
  await openKip(page, `dashboard/${index}`);
  await expect(page.locator('.grid-stack-item').first()).toBeVisible();
}

/** Starts editing the dashboard shown. */
export async function startEdit(page: Page): Promise<void> {
  await page.keyboard.press('Control+Shift+E');
  await expect(page.getByRole('button', { name: 'Save the dashboard' })).toBeVisible();
}

/** Ends the edit, keeping it. */
export const saveDashboard = (page: Page) => page.getByRole('button', { name: 'Save the dashboard' }).click();

/** Ends the edit, dropping it. */
export const cancelEdit = (page: Page) => page.getByRole('button', { name: 'Cancel the changes' }).click();

/**
 * Opens the options of a widget being edited, with a double tap near its top. Before the widget is chosen, the first
 * double tap may only choose it: then once more.
 *
 * @param page The page, in edit mode.
 * @param id The widget's id.
 * @returns The options dialog.
 */
export async function openOptions(page: Page, id: string): Promise<Locator> {
  const box = (await card(page, id).boundingBox())!;
  const dialog = page.getByRole('dialog');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + 15);
  await dialog.waitFor({ timeout: 3_000 }).catch(() => page.mouse.dblclick(box.x + box.width / 2, box.y + 15));
  await expect(dialog).toBeVisible();
  return dialog;
}

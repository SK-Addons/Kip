import type { NgGridStackWidget } from 'gridstack/dist/angular';
import { isEqual } from 'lodash-es';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { IJsonPatchOperation } from './application-data-api-client.service';
import type { Dashboard } from '../dashboard/dashboard.service';
import { UUID } from '../utils/uuid.util';
import { DefaultDashboard } from '../../../default-config/config.blank.dashboard';

export const DEFAULT_DASHBOARD_ICON = 'dashboard-dashboard';

/**
 * The name and icon that show a dashboard in a list, also when it has none of its own.
 * @param dashboard The dashboard.
 * @param index Its position in the list (0-based), which names it when it has no name.
 * @returns Its name and icon key.
 * @example dashboardLabel({ id: '1' }, 2); // { name: 'Dashboard 3', icon: 'dashboard-dashboard' }
 */
export function dashboardLabel(dashboard: Dashboard, index: number): { name: string; icon: string } {
  return { name: dashboard.name || `Dashboard ${index + 1}`, icon: dashboard.icon || DEFAULT_DASHBOARD_ICON };
}

/** What the dashboards' options dialog changes. */
export type TDashboardOptions = Partial<Pick<Dashboard, 'name' | 'icon' | 'collapseSplitShell'>>;

/**
 * A change of the dashboards: the list after it, and the JSON Patch that makes the same change in the file
 * (paths from the configuration's root). Each operation on a dashboard first tests its id at the position the
 * list gives: a file changed meanwhile by another device fails the test instead of being overwritten.
 */
export interface IDashboardsChange {
  dashboards: Dashboard[];
  patch: IJsonPatchOperation[];
}

const at = (index: number): string => `/dashboards/${index}`;
const indexOf = (dashboards: readonly Dashboard[], id: string): number => dashboards.findIndex(dashboard => dashboard.id === id);
const replaceAt = (dashboards: readonly Dashboard[], index: number, next: Dashboard): Dashboard[] =>
  dashboards.map((dashboard, i) => i === index ? next : dashboard);
const testId = (index: number, id: string): IJsonPatchOperation => ({ op: 'test', path: `${at(index)}/id`, value: id });

/**
 * Copies widgets, group children included, giving each one a new id (and its `widgetProperties.uuid`): datasets and
 * history series follow widget ids, so a copy shares none with its original.
 *
 * @param widgets The widgets to copy.
 * @returns The copies.
 * @example const copy = withNewWidgetIds(dashboard.configuration ?? []);
 */
export function withNewWidgetIds(widgets: readonly NgGridStackWidget[]): NgGridStackWidget[] {
  const copies = structuredClone(widgets) as NgGridStackWidget[];
  renewIds(copies);
  return copies;
}

function renewIds(widgets: NgGridStackWidget[]): void {
  for (const widget of widgets) {
    if (widget?.props?.widgetProperties) {
      widget.id = UUID.create();
      widget.props.widgetProperties.uuid = widget.id;
    }
    const children = widget?.subGridOpts?.children;
    if (Array.isArray(children)) renewIds(children as NgGridStackWidget[]);
  }
}

/**
 * The dashboard KIP starts with: "Dashboard 1" with its tutorial widget, under new ids.
 *
 * @returns A dashboard of its own.
 * @example const dashboards = [blankDashboard()];
 */
export function blankDashboard(): Dashboard {
  const [template] = DefaultDashboard;
  return { ...structuredClone(template), id: UUID.create(), configuration: withNewWidgetIds(template.configuration ?? []) };
}

/**
 * A new dashboard without widgets.
 *
 * @param name Its name.
 * @param options Its icon and split shell choice.
 * @returns The dashboard.
 * @example const dashboard = emptyDashboard('Dashboard 2');
 */
export function emptyDashboard(name: string, options: TDashboardOptions = {}): Dashboard {
  return {
    id: UUID.create(),
    name,
    icon: options.icon || DEFAULT_DASHBOARD_ICON,
    configuration: [],
    collapseSplitShell: options.collapseSplitShell ?? false
  };
}

/**
 * A configuration with at least one dashboard: KIP always shows something.
 *
 * @param config A configuration.
 * @returns It, or a copy with the blank dashboard when it has none.
 * @example const start = withStartingDashboard(template);
 */
export function withStartingDashboard(config: IConfig): IConfig {
  return Array.isArray(config.dashboards) && config.dashboards.length > 0 ? config : { ...config, dashboards: [blankDashboard()] };
}

/**
 * Adds a dashboard at the end. The patch first tests the whole list: an add sent again (its answer was lost)
 * fails instead of adding the dashboard twice.
 *
 * @param dashboards The list now.
 * @param dashboard The new dashboard.
 * @returns The change.
 * @example const change = addDashboard(list, emptyDashboard('Dashboard 2'));
 */
export function addDashboard(dashboards: readonly Dashboard[], dashboard: Dashboard): IDashboardsChange {
  return {
    dashboards: [...dashboards, dashboard],
    patch: [{ op: 'test', path: '/dashboards', value: dashboards }, { op: 'add', path: '/dashboards/-', value: dashboard }]
  };
}

/**
 * Changes a dashboard's options.
 *
 * @param dashboards The list now.
 * @param id The dashboard.
 * @param options The options to change.
 * @returns The change, or null when the dashboard is gone or nothing changes.
 * @example const change = updateDashboard(list, id, { name: 'Helm' });
 */
export function updateDashboard(dashboards: readonly Dashboard[], id: string, options: TDashboardOptions): IDashboardsChange | null {
  const index = indexOf(dashboards, id);
  if (index < 0) return null;
  const current = dashboards[index];
  const changed = (Object.keys(options) as (keyof TDashboardOptions)[]).filter(key => options[key] !== undefined && options[key] !== current[key]);
  if (changed.length === 0) return null;
  const next = { ...current, ...Object.fromEntries(changed.map(key => [key, options[key]])) };
  return {
    dashboards: replaceAt(dashboards, index, next),
    // `add` sets a member whether the dashboard has it yet or not.
    patch: [testId(index, id), ...changed.map((key): IJsonPatchOperation => ({ op: 'add', path: `${at(index)}/${key}`, value: next[key] }))]
  };
}

/**
 * Removes a dashboard. The last one is replaced by an empty one, in the same change.
 *
 * @param dashboards The list now.
 * @param id The dashboard.
 * @returns The change, or null when the dashboard is gone.
 * @example const change = removeDashboard(list, id);
 */
export function removeDashboard(dashboards: readonly Dashboard[], id: string): IDashboardsChange | null {
  const index = indexOf(dashboards, id);
  if (index < 0) return null;
  const patch: IJsonPatchOperation[] = [testId(index, id), { op: 'remove', path: at(index) }];
  const remaining = dashboards.filter(dashboard => dashboard.id !== id);
  if (remaining.length > 0) return { dashboards: remaining, patch };
  const replacement = emptyDashboard('Dashboard 1');
  return { dashboards: [replacement], patch: [...patch, { op: 'add', path: '/dashboards/-', value: replacement }] };
}

/**
 * Moves a dashboard to another position.
 *
 * @param dashboards The list now.
 * @param id The dashboard.
 * @param to Its new position.
 * @returns The change, or null when the dashboard is gone, already there, or the position is outside the list.
 * @example const change = moveDashboard(list, id, 0);
 */
export function moveDashboard(dashboards: readonly Dashboard[], id: string, to: number): IDashboardsChange | null {
  const from = indexOf(dashboards, id);
  if (from < 0 || from === to || to < 0 || to >= dashboards.length) return null;
  const next = [...dashboards];
  next.splice(to, 0, ...next.splice(from, 1));
  // JSON Patch `move` removes, then adds at `path`: the same positions as the splice.
  return { dashboards: next, patch: [testId(from, id), { op: 'move', from: at(from), path: at(to) }] };
}

/**
 * Saves the widgets of a dashboard, as one edit.
 *
 * @param dashboards The list now.
 * @param id The dashboard.
 * @param widgets Its widgets.
 * @returns The change, or null when the dashboard is gone or its widgets are the same.
 * @example const change = saveLayout(list, id, grid.save(false, false));
 */
export function saveLayout(dashboards: readonly Dashboard[], id: string, widgets: NgGridStackWidget[]): IDashboardsChange | null {
  const index = indexOf(dashboards, id);
  if (index < 0 || isEqual(dashboards[index].configuration ?? [], widgets)) return null;
  return {
    dashboards: replaceAt(dashboards, index, { ...dashboards[index], configuration: widgets }),
    patch: [testId(index, id), { op: 'add', path: `${at(index)}/configuration`, value: widgets }]
  };
}

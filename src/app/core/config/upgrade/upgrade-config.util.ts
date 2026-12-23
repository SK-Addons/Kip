import type { NgGridStackWidget } from 'gridstack/dist/angular';
import type { IAppConfig, IConfig } from '../../interfaces/app-settings.interfaces';
import { normalizeDeviceSelections } from '../../utils/tracked-devices.util';
import { LATEST_CONFIG_VERSION } from '../config-file';

/** Saved widget as written by KIP 4.x and older. */
type TLegacyWidget = NgGridStackWidget & {
  selector?: string;
  input?: { widgetProperties?: { type?: string; uuid?: string; config?: unknown } };
};

const SPLIT_SHELL_DEFAULTS: Partial<IAppConfig> = {
  splitShellEnabled: false, splitShellSide: 'left', splitShellWidth: 0.2, splitShellSwipeDisabled: false
};

/**
 * Converts a saved configuration to the current version, one step after the other:
 * - 11 (KIP 3) -> 12: 24-column grid, Host2 widgets, datasets kept in the Data Charts
 * - 12 (KIP 4) -> 13: gridstack's widget format, `selector`/`input` become `component`/`props`
 *
 * @param config The configuration, of version 11 or 12. It does not change.
 * @param log Told what each step changed.
 * @returns The configuration in the current version.
 * @example const upgraded = upgradeConfig(await storage.getConfig('user', 'default', 11));
 */
export function upgradeConfig(config: IConfig, log: (message: string) => void = () => undefined): IConfig {
  const upgraded = structuredClone(config);
  if (!Array.isArray(upgraded.dashboards)) upgraded.dashboards = [];
  if (upgraded.app?.configVersion === 11) toVersion12(upgraded.app, widgetsOfVersion11(upgraded), log);
  for (const dashboard of upgraded.dashboards) {
    if (Array.isArray(dashboard?.configuration)) dashboard.configuration = toVersion13(dashboard.configuration);
  }
  if (upgraded.app) upgraded.app.configVersion = LATEST_CONFIG_VERSION;
  return upgraded;
}

/** Version 11 has no groups: all its widgets are at the top level. */
function widgetsOfVersion11(config: IConfig): TLegacyWidget[] {
  return config.dashboards
    .flatMap(dashboard => Array.isArray(dashboard?.configuration) ? dashboard.configuration as TLegacyWidget[] : [])
    .filter(widget => !!widget && typeof widget === 'object');
}

function toVersion12(app: IAppConfig, widgets: TLegacyWidget[], log: (message: string) => void): void {
  for (const [key, value] of Object.entries(SPLIT_SHELL_DEFAULTS)) {
    (app as unknown as Record<string, unknown>)[key] ??= value;
  }

  // The datasets the user made become part of the charts that show them; those of the widgets themselves stay unused.
  const datasets = Array.isArray(app.dataSets) ? app.dataSets : [];
  const userDatasets = datasets.filter(({ editable }) => editable === true || editable === undefined);
  if (userDatasets.length) app.dataSets = datasets.filter(dataset => !userDatasets.includes(dataset));

  let charts = 0;
  for (const widget of widgets) {
    widget.selector = 'widget-host2';
    doubleGrid(widget);

    const config = widget.input?.widgetProperties?.config as Record<string, unknown> | undefined;
    const dataset = config && userDatasets.find(({ uuid }) => uuid === config['datasetUUID']);
    if (dataset) {
      config['datachartPath'] = dataset.path;
      config['datachartSource'] = dataset.pathSource;
      config['period'] = dataset.period;
      config['timeScale'] = dataset.timeScaleFormat;
      delete config['datasetUUID'];
      delete config['timeScaleFormat'];
      charts++;
    }

    const gauge = config?.['gauge'] as { enableNeedle?: boolean; useNeedle?: boolean } | undefined;
    if (gauge && typeof gauge === 'object' && 'useNeedle' in gauge) {
      gauge.enableNeedle = Boolean(gauge.enableNeedle ?? gauge.useNeedle);
      delete gauge.useNeedle;
    }
  }
  log(`[Upgrade] Converted ${widgets.length} widget(s) to the 24-column grid, and ${charts} Data Chart dataset(s).`);
}

/** The grid went from 12 columns to 24. gridstack does not save a width or height equal to its minimum, or to 1. */
function doubleGrid(widget: TLegacyWidget): void {
  const grid = widget as Record<string, unknown>;
  grid['w'] ??= Number(grid['minW']) || 1;
  grid['h'] ??= Number(grid['minH']) || 1;
  for (const key of ['x', 'y', 'w', 'h']) {
    const value = Number(grid[key]);
    if (value) grid[key] = value * 2;
  }
}

/** Widgets already in the current format are kept as they are. */
function toVersion13(widgets: TLegacyWidget[]): NgGridStackWidget[] {
  return widgets.map(widget => {
    if (!widget || typeof widget !== 'object') return widget;
    const { selector, input, ...converted } = widget;
    if (selector !== undefined) converted.component ??= selector;
    if (input !== undefined) converted.props ??= input;
    // KIP 4.8 saved a device selection per device and source, and charger and alternator groups by
    // `<id>||<source>`: a device is now one id, read from the widget's one source.
    normalizeDeviceSelections((converted.props as { widgetProperties?: { config?: unknown } } | undefined)?.widgetProperties?.config);
    const children = converted.subGridOpts?.children;
    if (Array.isArray(children)) {
      converted.subGridOpts = { ...converted.subGridOpts, children: toVersion13(children as TLegacyWidget[]) };
    }
    return converted;
  });
}

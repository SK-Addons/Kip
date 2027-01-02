import type { NgGridStackWidget } from 'gridstack/dist/angular';
import type { IAppConfig, IConfig, INotificationConfig } from '../../interfaces/app-settings.interfaces';
import type { TDeviceSettings } from '../local-config.service';
import { normalizeDeviceSelections } from '../../utils/tracked-devices.util';
import { repairedUnit } from '../../data/unit-list';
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
 * - 12 (KIP 4) -> 13: gridstack's widget format, `selector`/`input` become `component`/`props`, the
 *   controls of the Switch and Zones State panels hold their path, a widget's `displayName` and `showLabel`
 *   become `title` and `showTitle`, a gauge's `highlightsWidth` and `barStartPosition` become `zoneWidth` and
 *   `startPosition`, the Label's `noBgColor` turns into `showBgColor`, the Data Chart's `showAverageData` into `series`,
 *   and the wind speeds turned off in Windsteer and Racesteer (`awsEnable`, `twsEnable`) into empty corners;
 *   a latitude or a longitude in the degrees of an angle, a wrong number, takes those of a position (`repairedUnit()`)
 * - the notification settings: `disableSound` becomes the mutes of what it silenced, but the emergencies always show and sound;
 *   what KIP 5 has no more goes (`convertNotifications()`)
 * - the name and the Remote Control of the device leave the user's configuration (`instanceName`,
 *   `isRemoteControl`): they belong to the device now (D20, `deviceSettingsOf()`)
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
  if (upgraded.app) {
    upgraded.app.configVersion = LATEST_CONFIG_VERSION;
    convertNotifications(upgraded.app);
    delete upgraded.app.instanceName;
    delete upgraded.app.isRemoteControl;
  }
  return upgraded;
}

/**
 * The name and the Remote Control that KIP 4 kept in the user's configuration: the device that upgrades it takes
 * them (D20). Nothing when the configuration had no name.
 *
 * @param config The configuration of KIP 4 or before, as it was saved.
 * @returns The device's settings it held, or null.
 * @example const device = deviceSettingsOf(kip4Config); if (device) localConfig.setDevice(device);
 */
export function deviceSettingsOf(config: IConfig): TDeviceSettings | null {
  const name = config.app?.instanceName;
  if (typeof name !== 'string' || !name.trim()) return null;
  return { deviceName: name.trim(), remoteControl: config.app?.isRemoteControl === true };
}

/** The notification settings as KIP 4 and older saved them. */
interface ILegacyNotificationConfig {
  disableNotifications?: boolean;
  sound?: Partial<Record<'disableSound' | 'muteAlert' | 'muteWarn' | 'muteAlarm', boolean>>;
}

/**
 * KIP 4 kept the emergencies among the notifications, and one setting turned off all its sounds. They are apart now, and a matter
 * of safety: whatever was saved, they show and sound, `muteEmergency` included. Only the user turns them off, in KIP 5. A
 * missing value gets its default when the settings are read.
 */
function convertNotifications(app: IAppConfig): void {
  const saved = app.notificationConfig as unknown as ILegacyNotificationConfig | null | undefined;
  if (!saved || typeof saved !== 'object') return;
  const { disableSound, muteAlert, muteWarn, muteAlarm } = saved.sound ?? {};
  const sound = disableSound === true
    ? { muteApp: true, muteAlert: true, muteWarn: true, muteAlarm: true }
    : { muteAlert, muteWarn, muteAlarm };
  app.notificationConfig = {
    disableNotifications: saved.disableNotifications, disableEmergencies: false, sound: { ...sound, muteEmergency: false }
  } as INotificationConfig;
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
    const properties = (converted.props as TLegacyWidget['input'])?.widgetProperties;
    const config = properties?.config as Record<string, unknown> | undefined;
    normalizeDeviceSelections(config);
    convertPanelControls(properties);
    renameKeys(config, TITLE_KEYS);
    renameKeys(config?.['gauge'], GAUGE_KEYS);
    showBackgroundOf(config);
    repairUnits(config);
    if (properties?.type === 'widget-data-chart') seriesOf(config);
    if (properties?.type === 'widget-wind-steer') cornersOf(config, { awsEnable: 'topLeft', twsEnable: 'topRight' });
    if (properties?.type === 'widget-racesteer') cornersOf(config, { twsEnable: 'topLeft' });
    const children = converted.subGridOpts?.children;
    if (Array.isArray(children)) {
      converted.subGridOpts = { ...converted.subGridOpts, children: toVersion13(children as TLegacyWidget[]) };
    }
    return converted;
  });
}

/** A panel as KIP 4 and older saved it: its controls, and their paths in a list of its own, linked by `pathID`. */
interface ILegacyPanelConfig {
  multiChildCtrls?: { ctrlLabel?: string; type?: string; pathID?: string; color?: string; isNumeric?: boolean }[];
  paths?: unknown;
  zonesOnlyPaths?: boolean;
  controls?: object[];
}

const CONTROL_TYPES: Record<string, string> = { 1: 'toggle', 2: 'push', 3: 'indicator' };

function convertPanelControls(widget: { type?: string; config?: unknown } | undefined): void {
  const isSwitch = widget?.type === 'widget-boolean-switch';
  if (!isSwitch && widget?.type !== 'widget-zones-state-panel') return;
  const config = widget.config as ILegacyPanelConfig | undefined;
  if (!config || !Array.isArray(config.multiChildCtrls)) return;

  const paths = (Array.isArray(config.paths) ? config.paths : []) as { pathID?: string; path?: string; source?: string; sampleTime?: number | string }[];
  config.controls = config.multiChildCtrls.map((control, index) => {
    const path = paths.find(({ pathID }) => pathID !== undefined && pathID === control.pathID);
    return {
      id: control.pathID || `control-${index}`,
      label: control.ctrlLabel ?? '',
      color: control.color || 'contrast',
      ...(isSwitch && { type: CONTROL_TYPES[control.type ?? ''] ?? 'toggle', numeric: control.isNumeric === true }),
      path: { path: path?.path ?? null, source: path?.source ?? 'default', sampleTime: Number(path?.sampleTime) || 500 }
    };
  });
  delete config.multiChildCtrls;
  delete config.paths;
  delete config.zonesOnlyPaths;
}

/** The title of a widget, groups included: KIP 4 called it `displayName`, and its switch `showLabel`. */
const TITLE_KEYS: Record<string, string> = { displayName: 'title', showLabel: 'showTitle' };
/** The Radial and Linear gauges: the width of their zone bands, and where their scale starts. */
const GAUGE_KEYS: Record<string, string> = { highlightsWidth: 'zoneWidth', barStartPosition: 'startPosition' };

/** Renames the keys of an object in place, a value under the new key kept. */
function renameKeys(object: unknown, names: Record<string, string>): void {
  if (!object || typeof object !== 'object') return;
  const keys = object as Record<string, unknown>;
  for (const [legacy, current] of Object.entries(names)) {
    if (!(legacy in keys)) continue;
    keys[current] ??= keys[legacy];
    delete keys[legacy];
  }
}

/** The Label said when its background was off (`noBgColor`); its section's checkbox says when it is on (`showBgColor`). */
function showBackgroundOf(config: Record<string, unknown> | undefined): void {
  if (!config || !('noBgColor' in config)) return;
  config['showBgColor'] ??= config['noBgColor'] !== true;
  delete config['noBgColor'];
}

/** The Data Chart always drew the value, and the moving average with it (`showAverageData`): `series` says what it draws. */
function seriesOf(config: Record<string, unknown> | undefined): void {
  if (!config || !('showAverageData' in config)) return;
  config['series'] ??= config['showAverageData'] === false ? 'value' : 'both';
  delete config['showAverageData'];
}

/**
 * Windsteer and Racesteer showed the wind speeds in their top corners, each with its switch: `corners` says what each one shows.
 *
 * @param switches The corner of each switch.
 */
function cornersOf(config: Record<string, unknown> | undefined, switches: Record<string, string>): void {
  if (!config) return;
  const off = Object.entries(switches).filter(([key]) => config[key] === false);
  if (off.length) config['corners'] ??= Object.fromEntries(off.map(([, corner]) => [corner, { readout: 'none' }]));
  delete config['awsEnable'];
  delete config['twsEnable'];
}

/** The display units of a widget: of each of its paths, and of the one that a Data Chart draws. */
function repairUnits(config: Record<string, unknown> | undefined): void {
  if (!config) return;
  const paths = Object.values(config['paths'] ?? {}) as ({ path?: string | null; convertUnitTo?: unknown } | null)[];
  for (const path of paths) {
    if (typeof path?.convertUnitTo === 'string') path.convertUnitTo = repairedUnit(path.path, path.convertUnitTo);
  }
  if (typeof config['convertUnitTo'] === 'string') config['convertUnitTo'] = repairedUnit(config['datachartPath'] as string | undefined, config['convertUnitTo']);
}

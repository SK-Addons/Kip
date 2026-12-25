import { getElectricalWidgetFamilyDescriptor } from '../contracts/electrical-widget-family.contract';
import type { IKipConcreteSeriesDefinition, IKipSeriesDefinition, IKipTemplateSeriesDefinition, TElectricalFamilyKey } from '../contracts/kip-series-contract';
import type { IWidget } from '../interfaces/widgets-interface';
import type { WidgetConfig } from '../widget/widget-config';
import type { WidgetDefinition } from '../widget/widget-definition';
import { withListPaths } from '../widget/widget-options';
import { resolvedConfig } from '../widget/widget-paths';
import { normalizeTrackedDevices } from '../utils/tracked-devices.util';
import { isWildcardPath } from '../utils/wildcard-path.util';
import { datasetsForWidget } from './widget-dataset-orchestrator.service';

/** How long the plugin keeps the series of a widget that is no chart. */
const RETENTION_MS = 24 * 60 * 60 * 1000;

/** The config key that holds the device selection of each electrical family. */
const FAMILY_CONFIG_KEYS: Record<TElectricalFamilyKey, string> = {
  batteries: 'bms',
  solar: 'solarCharger',
  chargers: 'charger',
  inverters: 'inverter',
  alternators: 'alternator',
  ac: 'ac',
};

/** The end of the series id of each dataset of the chart widgets. The plugin knows a series by its id: keep them. */
const CHART_SERIES: Record<string, readonly string[]> = {
  'widget-data-chart': ['datachart'],
  'widget-windtrends-chart': ['wind-direction', 'wind-speed']
};

/**
 * The history series the KIP plugin records for a widget:
 * - a chart: one per dataset;
 * - an electrical widget: one template, that the plugin expands into one series per device and metric;
 * - any other widget: one per numeric path and source, unless its definition opts out (`automaticHistory`).
 *
 * @param widget The widget, with its saved config.
 * @param definition The definition of its type: its config file completes and describes the saved config.
 * @returns The series; empty when there is nothing to record.
 * @example const series = seriesForWidget(widget, widgetService.getDefinition(widget.type));
 */
export function seriesForWidget(widget: IWidget | null | undefined, definition?: Pick<WidgetDefinition, 'config' | 'automaticHistory'>): IKipSeriesDefinition[] {
  if (!widget?.type || !widget.uuid || definition?.automaticHistory === false) return [];
  const { uuid, type } = widget;
  const cfg = withListPaths(resolvedConfig(definition?.config, widget.config), definition?.config.OPTIONS);

  const chartSeries = CHART_SERIES[type];
  if (chartSeries) {
    return datasetsForWidget(uuid, type, cfg).map((dataset, index) => ({
      ...ownedBy(uuid, type),
      seriesId: `${uuid}:${chartSeries[index]}`,
      datasetUuid: dataset.uuid,
      path: dataset.path,
      source: dataset.pathSource,
      timeScale: dataset.timeScaleFormat,
      period: dataset.period,
      retentionDurationMs: null
    }));
  }

  return electricalSeries(uuid, type, cfg) ?? numericSeries(uuid, type, cfg);
}

function ownedBy(uuid: string, type: string) {
  return { ownerWidgetUuid: uuid, ownerWidgetSelector: type, context: null, sampleTime: null, enabled: true };
}

/** What the series of a widget that is no chart share. */
function automatic(uuid: string, type: string, cfg: WidgetConfig) {
  return {
    ...ownedBy(uuid, type),
    timeScale: textOrNull(cfg.timeScale),
    period: numberOrNull(cfg.period),
    retentionDurationMs: RETENTION_MS
  };
}

function electricalSeries(uuid: string, type: string, cfg: WidgetConfig): IKipTemplateSeriesDefinition[] | null {
  const family = getElectricalWidgetFamilyDescriptor(type);
  if (!family?.templateExpansionMode) return null;

  // By id: the data of every device comes from the widget's one source. None selected means all of them.
  const selection = cfg[FAMILY_CONFIG_KEYS[family.familyKey]] as { trackedDevices?: unknown } | null | undefined;
  const devices = normalizeTrackedDevices(selection?.trackedDevices);
  const id = `${uuid}:${family.familyKey}-template`;
  return [{
    ...automatic(uuid, type, cfg),
    ownerWidgetSelector: family.selector,
    seriesId: id,
    datasetUuid: id,
    path: `${family.selfRootPath}.*`,
    source: 'default',
    expansionMode: family.templateExpansionMode,
    familyKey: family.familyKey,
    allowedIds: devices.length ? devices.map(device => device.id) : null,
    trackedDevices: devices.length ? devices : null
  }];
}

function numericSeries(uuid: string, type: string, cfg: WidgetConfig): IKipConcreteSeriesDefinition[] {
  const series = new Map<string, IKipConcreteSeriesDefinition>();
  for (const pathConfig of Object.values(cfg.paths ?? {})) {
    const path = textOrNull(pathConfig.path);
    // A wildcard (a device widget's discovery path) is no single series.
    if (pathConfig.pathType !== 'number' || !path || isWildcardPath(path)) continue;

    const source = textOrNull(pathConfig.source);
    const key = `${path}|${source ?? 'default'}`;
    if (series.has(key)) continue;

    const pathKey = slugify(path);
    const sourceKey = slugify(source ?? 'default');
    series.set(key, {
      ...automatic(uuid, type, cfg),
      seriesId: `${uuid}:auto:${pathKey}:${sourceKey}`,
      datasetUuid: `${uuid}:${pathKey}:${sourceKey}`,
      path,
      source,
      sampleTime: numberOrNull(pathConfig.sampleTime)
    });
  }
  return [...series.values()];
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() || null : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

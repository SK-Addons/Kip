import { inject, Service } from '@angular/core';
import { getElectricalWidgetFamilyDescriptor } from '../contracts/electrical-widget-family.contract';
import {
  ELECTRICAL_METRICS,
  historyPath,
  isKipSeriesEnabled,
  isKipTemplateSeriesDefinition,
  type IKipSeriesDefinition,
  type IKipTemplateSeriesDefinition
} from '../contracts/kip-series-contract';
import type { IWidget } from '../interfaces/widgets-interface';
import type { WidgetConfig } from '../widget/widget-config';
import { DashboardHistorySeriesSyncService } from './dashboard-history-series-sync.service';
import { HistoryApiClientService, withHistorySource } from './history-api-client.service';
import { historyPoints, type IHistoryPoint } from './history-points.util';
import { WidgetService } from '../widget/widget.service';
import { KipSeriesApiClientService } from './kip-series-api-client.service';

/** The periods a widget's history can be shown for, as the History API names them, and their length in seconds. */
const HISTORY_PERIODS = { PT15M: 900, PT1H: 3_600, PT8H: 28_800, PT24H: 86_400 } as const;

export type THistoryPeriod = keyof typeof HISTORY_PERIODS;

/** How many values are asked for over a period, whatever its length. */
const POINTS_PER_PERIOD = 120;

/**
 * The history to show for a widget: its series, then their values. `DashboardHistorySeriesSyncService` says which
 * series KIP records for it; this service finds the ones that can be read, the devices of an electrical widget
 * included. It only reads.
 */
@Service({ autoProvided: false })
export class WidgetHistorySeriesService {
  private readonly sync = inject(DashboardHistorySeriesSyncService);
  private readonly kipSeries = inject(KipSeriesApiClientService);
  private readonly widgets = inject(WidgetService);
  private readonly historyApi = inject(HistoryApiClientService);

  /**
   * The history series of a widget. For an electrical widget, the plugin's list gives one series per device and
   * metric; without that list, its template series is returned, for `concreteSeries()` to resolve.
   *
   * @param widget The widget, with its config.
   * @returns The series; empty when the widget has no history to show.
   * @example const series = await widgetHistory.seriesOf(widget);
   */
  public async seriesOf(widget: IWidget): Promise<IKipSeriesDefinition[]> {
    if (!widget.config) {
      return [];
    }

    const series = await this.withPluginSeries(widget.uuid, this.sync.resolveSeriesForWidget(widget));
    return hasHistoryToShow({ ...widget, config: this.widgets.followedConfig(widget.type, widget.config) }, series) ? series : [];
  }

  /**
   * Resolves a series on a template or wildcard path into one series per path that has history.
   *
   * @param series The series to resolve; one on an exact path is returned as it is.
   * @param period The period to look for paths in.
   * @returns The series to read, in the order of the server's paths. The given series alone when no path matches.
   * @example const series = await widgetHistory.concreteSeries(template, 'PT1H');
   */
  public async concreteSeries(series: IKipSeriesDefinition, period: THistoryPeriod): Promise<IKipSeriesDefinition[]> {
    const path = historyPath(series.path);
    if (!isKipTemplateSeriesDefinition(series) && !path.endsWith('.*')) {
      return [series];
    }

    const prefix = withoutWildcard(path);
    if (!prefix) {
      return [series];
    }

    const paths = matchingPaths(series, prefix, await this.historyApi.getPaths({ duration: period }) ?? []);
    if (!paths.length) {
      return [series];
    }

    return paths.map((concretePath, index) => ({
      ...series,
      seriesId: `${series.seriesId}:resolved:${index}`,
      datasetUuid: `${series.datasetUuid}:resolved:${index}`,
      path: concretePath,
      expansionMode: null,
      familyKey: null,
      allowedIds: null,
      trackedDevices: undefined
    }));
  }

  /**
   * Reads the average values of a series, from the series' own source.
   *
   * @param series A series on an exact path.
   * @param period The period to read, up to now.
   * @returns The values in SI units, oldest first; empty when there are none or they cannot be read.
   * @example const points = await widgetHistory.valuesOf(series, 'PT1H');
   */
  public async valuesOf(series: IKipSeriesDefinition, period: THistoryPeriod): Promise<IHistoryPoint[]> {
    const path = historyPath(series.path);
    if (!path) {
      return [];
    }

    const response = await this.historyApi.getValues({
      paths: withHistorySource(`${path}:avg`, series.source),
      context: series.context?.trim() || (path === series.path ? undefined : 'vessels.self'),
      duration: period,
      resolution: Math.round(HISTORY_PERIODS[period] / POINTS_PER_PERIOD)
    });
    return historyPoints(response);
  }

  /** Replaces the template series by the ones the plugin made from them; keeps them when its list cannot be read. */
  private async withPluginSeries(widgetUuid: string, series: IKipSeriesDefinition[]): Promise<IKipSeriesDefinition[]> {
    const templates = series.filter(isKipTemplateSeriesDefinition);
    if (!templates.length) {
      return series;
    }

    const pluginSeries = await this.kipSeries.getSeriesDefinitions();
    if (!pluginSeries) {
      return series;
    }

    const prefixes = templates.map(template => `${withoutWildcard(historyPath(template.path))}.`);
    return pluginSeries.filter(candidate => {
      const path = historyPath(candidate.path);
      return candidate.ownerWidgetUuid === widgetUuid
        && isKipSeriesEnabled(candidate)
        && prefixes.some(prefix => path.startsWith(prefix));
    });
  }
}

/** An electrical widget needs one enabled series; any other widget, one on a numeric path of its config. */
function hasHistoryToShow(widget: IWidget, series: IKipSeriesDefinition[]): boolean {
  const enabled = series.filter(isKipSeriesEnabled);
  if (getElectricalWidgetFamilyDescriptor(widget.type)?.templateExpansionMode) {
    return enabled.length > 0;
  }

  const numericPaths = numericPathsOf(widget.config?.paths);
  return enabled.some(({ path }) => numericPaths.has((path ?? '').trim()));
}

function numericPathsOf(paths: WidgetConfig['paths'] | undefined): ReadonlySet<string> {
  return new Set(
    Object.values(paths ?? {})
      .filter(pathConfig => pathConfig?.pathType === 'number')
      .map(pathConfig => (pathConfig.path ?? '').trim())
      .filter(path => path.length > 0)
  );
}

function withoutWildcard(path: string): string {
  return path.replace(/\.\*$/, '');
}

function matchingPaths(series: IKipSeriesDefinition, prefix: string, availablePaths: string[]): string[] {
  const paths = [...new Set(availablePaths.map(historyPath))].filter(path => path.startsWith(`${prefix}.`));
  return isKipTemplateSeriesDefinition(series)
    ? paths.filter(path => matchesTemplate(path.slice(prefix.length + 1), series))
    : paths;
}

/** Whether what follows the family's root (`house.current`) is a metric of the template, on a device it allows. */
function matchesTemplate(deviceAndMetric: string, template: IKipTemplateSeriesDefinition): boolean {
  const family = getElectricalWidgetFamilyDescriptor(template.ownerWidgetSelector)?.familyKey;
  const metric = family && ELECTRICAL_METRICS[family].find(name => deviceAndMetric.endsWith(`.${name}`));
  if (!metric) {
    return false;
  }

  const allowedIds = (template.allowedIds ?? []).map(id => String(id).trim()).filter(id => id.length > 0);
  // A device id may hold dots, so it is all that comes before the metric.
  const deviceId = deviceAndMetric.slice(0, -metric.length - 1).trim();
  return !allowedIds.length || allowedIds.includes(deviceId);
}

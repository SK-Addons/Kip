import { inject, linkedSignal, Signal, Service } from '@angular/core';
import type { NgGridStackWidget } from 'gridstack/dist/angular';
import type { IDatasetServiceDatasetConfig } from './dataset-stream.service';
import type { TimeScaleFormat } from './time-scale.util';
import type { IWidget, IWidgetPath, IWidgetSvcConfig } from '../interfaces/widgets-interface';
import { ConfigService } from '../config/config.service';
import { DashboardService } from '../dashboard/dashboard.service';

/** A dataset a widget wants: its configuration, without the path's base unit, read when it starts. */
export type TDatasetSpec = Omit<IDatasetServiceDatasetConfig, 'baseUnit'>;


/**
 * Same recording: a dataset starts again when any of its wanted settings changes.
 *
 * @param running The dataset recording.
 * @param wanted The dataset wanted.
 * @returns True when nothing changes.
 */
export function sameSpec(running: TDatasetSpec, wanted: TDatasetSpec): boolean {
  const keys = new Set([...Object.keys(running), ...Object.keys(wanted)].filter(key => key !== 'baseUnit')) as Set<keyof TDatasetSpec>;
  return [...keys].every(key => running[key] === wanted[key]);
}

const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const sourceOf = (value: unknown): string => text(value) || 'default';

/**
 * The datasets a widget wants, from its config. Each one belongs to the widget by its UUID: the widget's UUID, or
 * `<uuid>-<suffix>` for a widget with several.
 * - Data Chart: its path, with its source, time scale and period.
 * - Numeric: its path, while its mini-chart is shown; a short window sampled every 500 ms.
 * - Wind Trends: true wind direction (`-twd`) and speed (`-tws`) over its time scale.
 *
 * A key missing from an older saved config takes the widget's `DEFAULT_CONFIG` value, so the result never depends
 * on whether the widget's code is loaded yet.
 *
 * @param uuid The widget's UUID.
 * @param type The widget's type.
 * @param cfg Its saved config.
 * @returns The datasets, none for other widgets.
 * @example const [chart] = datasetsForWidget('w-1', 'widget-data-chart', { datachartPath: 'self.navigation.speedOverGround', timeScale: 'minute', period: 10 });
 */
export function datasetsForWidget(uuid: string, type: string, cfg: IWidgetSvcConfig): TDatasetSpec[] {
  switch (type) {
    case 'widget-data-chart': {
      const path = text(cfg.datachartPath);
      if (!path) return [];
      const source = sourceOf(cfg.datachartSource);
      return [{
        uuid, path, pathSource: source,
        timeScaleFormat: (cfg.timeScale ?? 'minute') as TimeScaleFormat,
        period: Number(cfg.period ?? 10),
        // The chart's unit too: a dataset restarts, and its chart is built again, when one of these changes.
        label: [path, cfg.convertUnitTo, cfg.datachartSource, cfg.timeScale, cfg.period].join('|')
      }];
    }
    case 'widget-numeric': {
      const numericPath = (cfg.paths as Record<string, IWidgetPath> | undefined)?.['numericPath'];
      const path = text(numericPath?.path);
      if (!cfg.showMiniChart || !path) return [];
      return [{
        uuid, path, pathSource: sourceOf(numericPath?.source),
        timeScaleFormat: 'minute', period: 0.2, label: `simple-chart-${uuid}`,
        // Most values change less often than the 100 ms of so short a window: the line would be drawn as steps.
        sampleTime: 500
      }];
    }
    case 'widget-windtrends-chart': {
      const timeScaleFormat = (text(cfg.timeScale) || 'Last 30 Minutes') as TimeScaleFormat;
      return [
        { uuid: `${uuid}-twd`, path: 'self.environment.wind.directionTrue', pathSource: 'default', timeScaleFormat, period: 30, label: `windtrends-${uuid}` },
        { uuid: `${uuid}-tws`, path: 'self.environment.wind.speedTrue', pathSource: 'default', timeScaleFormat, period: 30, label: `speedtrends-${uuid}` }
      ];
    }
    default:
      return [];
  }
}

/**
 * Decides which datasets KIP records: those the widgets of all dashboards want, groups included. The dashboard
 * being edited counts with its draft, so a chart added during an edit records at once, and a cancelled edit
 * leaves nothing behind. Datasets are not saved: they follow the widgets. `DatasetStreamService` starts and stops
 * them to match `wanted`.
 *
 * @example const wanted = inject(WidgetDatasetOrchestratorService).wanted();
 */
@Service({ autoProvided: false })
export class WidgetDatasetOrchestratorService {
  private readonly config = inject(ConfigService);
  private readonly dashboard = inject(DashboardService);

  /**
   * The datasets wanted now. None before a configuration is ready, nor while an older one waits for its upgrade.
   * While a configuration is read again (`loading`), the last ones stay: recording goes on through it.
   */
  public readonly wanted: Signal<TDatasetSpec[]> = linkedSignal<{ status: string; nodes: NgGridStackWidget[] }, TDatasetSpec[]>({
    source: () => {
      const draft = this.dashboard.draft();
      const nodes = this.dashboard.dashboards()
        .flatMap(dashboard => dashboard.id === draft?.id ? draft.widgets : dashboard.configuration ?? []);
      return { status: this.config.status(), nodes };
    },
    computation: ({ status, nodes }, previous) => {
      if (status === 'loading' && previous) return previous.value;
      if (status !== 'ready') return [];
      const wanted = new Map<string, TDatasetSpec>();
      this.collect(nodes, wanted);
      return [...wanted.values()];
    },
    // Moving a widget, or a change of another one, wants the same datasets: nothing to follow.
    equal: (a, b) => a.length === b.length && a.every((spec, i) => spec.uuid === b[i].uuid && sameSpec(spec, b[i]))
  });

  private collect(nodes: readonly NgGridStackWidget[] | undefined, sink: Map<string, TDatasetSpec>): void {
    for (const node of nodes ?? []) {
      const widget = node?.props?.widgetProperties as IWidget | undefined;
      if (widget?.type && widget.uuid) {
        for (const dataset of datasetsForWidget(widget.uuid, widget.type, widget.config ?? {} as IWidgetSvcConfig)) sink.set(dataset.uuid, dataset);
      }
      this.collect(node?.subGridOpts?.children as NgGridStackWidget[] | undefined, sink);
    }
  }
}

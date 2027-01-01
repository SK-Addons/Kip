import { IDatasetServiceDatasetConfig } from '../../core/history/dataset-stream.service';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { Component, OnDestroy, ElementRef, viewChild, inject, effect, NgZone, input, untracked, computed, signal } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatapoint, IDatasetServiceDataSourceInfo } from '../../core/history/dataset-stream.service';
import { Subscription } from 'rxjs';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { UnitsService } from '../../core/data/units.service';
import { convertedOr } from '../../core/data/inverse-units';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { ITheme } from '../../core/theme/theme.service';

import { Chart, ChartConfiguration, ChartData, ChartDataset, Scale, TimeUnit } from 'chart.js';
import 'chartjs-adapter-date-fns';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { readingWidthEm, unitWidthEm } from '../../widget-kit/text/text.util';
import { getColors, zoneColorVar } from '../../core/theme/theme-colors.util';
import { gradientFill, withAlpha } from '../../widget-kit/charts/gradient-fill';
import { CURRENT_POINT_RADIUS, drawingScale } from '../../widget-kit/charts/current-point';
import { chartMarks } from './chart-marks';
import { zoneStateAt } from '../../widget-kit/gauges/zones-highlight.util';
import { chartZones, zoneLineColor } from './chart-zones';
import { DEFAULT_CONFIG, type DataChartConfig } from './widget-data-chart.config';

interface AnnPlugin {
  annotation?: {
    annotations?: Record<string, { value?: number; display?: boolean }>
  }
}
/** A point; its value is null where the unit gives no number: a gap in the line. */
interface IDataSetRow { x: number | null, y: number | null }

type Series = 'value' | 'average';

/** The series drawn, in the order of the chart's datasets. */
const shownSeries = ({ series }: DataChartConfig): Series[] => series === 'both' ? ['value', 'average'] : [series];

/** The series that the reading and the mark on the current value follow: the chosen one, or the only one shown. */
const mainSeries = ({ series, trackAgainstAverage }: DataChartConfig): Series =>
  series !== 'both' ? series : trackAgainstAverage ? 'average' : 'value';

/** What every line has. Unlike a tension, 'monotone' does not dip before a rise or go past the values. */
const COMMON_STYLE = {
  parsing: false, cubicInterpolationMode: 'monotone', borderCapStyle: 'round', borderJoinStyle: 'round',
  pointHoverRadius: 0, pointHitRadius: 0, pointBorderWidth: 0
} as const;

/** What the options give a line: its place, its points or its stroke, and its fill. */
type LineStyle = Pick<ChartDataset<'line'>, 'order' | 'pointRadius' | 'borderWidth' | 'fill'>;

/** The main series is thick and drawn on top, with the fill under it. The other one is thin. The value may be points. */
function lineStyle(config: DataChartConfig, series: Series): LineStyle {
  const main = series === mainSeries(config);
  const points = series === 'value' && config.showDataPoints;
  const [radius, width] = main ? [2.5, 5] : [1.5, 1.5];
  return {
    order: main ? 0 : 1,
    pointRadius: points ? ({ chart }) => radius * drawingScale(chart) : 0,
    borderWidth: points ? 0 : ({ chart }) => width * drawingScale(chart),
    // Down to the bottom, or to the low side of a vertical chart: a value far below any scale, cut at the chart's edge.
    fill: !main ? false : config.verticalChart ? { value: Number.MIN_SAFE_INTEGER } : 'start'
  };
}

/** Length of the scale's ticks, from the chart to its numbers: Chart.js's own. */
const TICK_LENGTH = 8;
/**
 * Space after the ticks that keeps the scale's numbers 3 px away from the mark on the current value. It follows the size
 * of the chart: Chart.js reads it as any scriptable option, but its types only know a number.
 */
const scaleNumbersPadding = (({ chart }: { chart: Chart }) =>
  Math.max(3, Math.ceil(CURRENT_POINT_RADIUS * drawingScale(chart)) + 3 - TICK_LENGTH)) as unknown as number;

@Component({
  selector: 'widget-data-chart',
  templateUrl: './widget-data-chart.component.html',
  styleUrl: './widget-data-chart.component.scss',
  imports: [WidgetLayoutComponent]
})
export class WidgetDataChartComponent implements OnDestroy {
  // Host2 functional inputs supplied by host container
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Host2 runtime directive (merged config)
  private readonly config = widgetConfig(DEFAULT_CONFIG);

  private readonly dsService = inject(DatasetStreamService);
  private readonly streams = inject(WidgetDataDirective);
  private readonly ngZone = inject(NgZone);
  private readonly unitsService = inject(UnitsService);
  readonly widgetDataChart = viewChild('widgetDataChart', { read: ElementRef });
  public lineChartData: ChartData<'line', { x: number, y: number }[]> = { datasets: [] };
  public lineChartOptions: NonNullable<ChartConfiguration<'line', IDataSetRow[]>['options']> = {
    parsing: false,
    datasets: { line: { pointRadius: 0, pointHoverRadius: 0, tension: 0.4 } },
    animations: { tension: { easing: 'easeInOutCubic' } }
  };
  public readonly lineChartType = 'line' as const;
  private chart: Chart<'line', IDataSetRow[]> | null = null;
  private dsServiceSub: Subscription | null = null;
  private datasetConfig: IDatasetServiceDatasetConfig | null = null;
  private dataSourceInfo: IDatasetServiceDataSourceInfo | null = null;
  /** The config the chart was built with. */
  private builtWith: DataChartConfig | null = null;
  /** The last point received, whose reading is in the header. */
  private readonly lastPoint = signal<IDatasetServiceDatapoint | null>(null);
  private lastAverageValue: number | null = null;
  // Header (title, current value, unit) is HTML so it scales with the tile like the other widgets.
  /** The reading of the last point: that of the main series. */
  protected readonly valueText = computed(() => {
    const cfg = this.config();
    const data = this.lastPoint()?.data;
    const reading = this.inUnit(mainSeries(cfg) === 'average' ? (data?.sma ?? data?.value) : data?.value);
    return reading === null ? '--' : formatNumber(reading, cfg.numDecimal ?? 1);
  });
  protected readonly title = computed(() => this.config().title ?? '');
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  protected readonly showTitle = computed(() => this.config().showTitle ?? true);
  /** The value scale is shown beside the chart. A vertical chart has it above. */
  protected readonly scaleBeside = computed(() => {
    const cfg = this.config();
    return !!cfg.showYScale && !cfg.verticalChart;
  });
  protected readonly unitText = computed(() => this.unitsService.getSymbol(this.config().convertUnitTo));
  /** Reading width in em (digits as 8) with its unit, for its fit-to-width size. */
  protected readonly readingEm = computed(() => {
    return Math.max(1, readingWidthEm(this.valueText(), '600') + unitWidthEm(this.unitText()));
  });

  protected hasPath = computed<boolean>(() => {
    const cfg = this.config();
    return !!cfg.datachartPath;
  });
  /** The zones of the charted path. */
  private readonly zones = this.streams.chartedZones(() => {
    const { datachartPath, datachartSource, convertUnitTo } = this.config();
    return { path: datachartPath, source: datachartSource, unit: convertUnitTo };
  });
  /**
   * The colour of the reading: that of the zone of the value, even when the reading is the moving average. From the point
   * shown, not from the state that Signal K gives the path: a long chart shows a value that is up to minutes old.
   */
  protected readonly readingColor = computed(() => {
    const value = this.inUnit(this.lastPoint()?.data.value);
    return value === null ? null : zoneColorVar(zoneStateAt(value, this.zones()));
  });
  private readonly zoneDrawing = chartZones(() => ({ zones: this.zones(), theme: this.theme(), bands: this.config().showZoneBands }));
  /** Its highest and lowest points, and the dot on its current value. */
  private readonly marks = chartMarks(() => {
    const cfg = this.config();
    const theme = this.theme();
    return {
      mainLine: shownSeries(cfg).indexOf(mainSeries(cfg)),
      maximum: cfg.showDatasetMaximumValueLine,
      minimum: cfg.showDatasetMinimumValueLine,
      decimals: cfg.numDecimal ?? 1,
      color: this.colors().color,
      contrast: theme.contrast,
      background: theme.cardColor
    };
  });
  /** The widget's colour and its softer shades. */
  private readonly colors = computed(() => getColors(this.colorRole(), this.theme()));
  /** The widget's dataset, as `WidgetDatasetOrchestratorService` derives it from its config: a new one when it starts again. */
  private readonly dataset = computed(() => this.dsService.datasets().get(this.id()));

  constructor() {
    // The dataset started (again), or the canvas is there: the chart is built for it.
    effect(() => {
      this.dataset();
      const canvas = this.widgetDataChart();
      if (!canvas) return;
      untracked(() => {
        const cfg = this.config();
        this.rebuildForDataset(cfg);
      });
    });

    // Effect: react to Display config, theme or zones changes
    effect(() => {
      const cfg = this.config();
      const theme = this.theme();
      this.zones();
      if (!theme) return;
      untracked(() => {
        if (!this.chart) return;
        // The lines and their rows depend on these: the chart is built again, with the history of its dataset.
        if (this.builtWith?.verticalChart !== cfg.verticalChart || this.builtWith.series !== cfg.series) {
          this.rebuildForDataset(cfg);
          return;
        }
        this.setChartOptions(cfg);
        this.styleDatasets(cfg);
        this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
      });
    });

  }

  private rebuildForDataset(cfg: DataChartConfig): void {
    if (!cfg.datachartPath) return; // Widget not yet configured
    if (!this.widgetDataChart()) return; // View not ready yet

    this.dsServiceSub?.unsubscribe(); // Cleanup old subscription & chart data
    this.lineChartData.datasets = [];

    this.datasetConfig = this.dsService.getDatasetConfig(this.id()) ?? null;
    this.dataSourceInfo = this.dsService.getDataSourceInfo(this.id()) ?? null;
    if (!this.datasetConfig) return; // dataset not ready yet
    this.builtWith = cfg;
    this.createDatasets(cfg);
    this.setChartOptions(cfg);
    // Always recreate chart instance on rebuild to ensure orientation/scale axis changes apply
    this.chart?.destroy();
    const canvas = this.widgetDataChart()?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!ctx) {
      return;
    }

    this.chart = new Chart<'line', IDataSetRow[]>(ctx, {
      type: this.lineChartType,
      data: this.lineChartData,
      options: this.lineChartOptions,
      plugins: [this.zoneDrawing, this.marks]
    });
    this.startStreaming();
    this.ngZone.runOutsideAngular(() => this.chart?.update());
  }

  private setChartOptions(cfg: DataChartConfig): void {
    const datasetConfig = this.datasetConfig;
    if (!datasetConfig) {
      return;
    }

    this.lineChartOptions.maintainAspectRatio = false;
    this.lineChartOptions.animation = false;
    this.lineChartOptions.indexAxis = cfg.verticalChart ? 'y' : 'x';

    const fixed = cfg.enableMinMaxScaleLimit;
    const limits = {
      suggestedMin: fixed ? undefined : (cfg.yScaleSuggestedMin ?? undefined),
      suggestedMax: fixed ? undefined : (cfg.yScaleSuggestedMax ?? undefined),
      min: fixed ? (cfg.yScaleMin ?? undefined) : undefined,
      max: fixed ? (cfg.yScaleMax ?? undefined) : undefined
    };
    const showScale = cfg.showYScale;
    // The lines across the chart: at the numbers of the scale, or only three when it shows none.
    const valueLines = {
      // Room for the numbers of the highest and lowest points.
      grace: !fixed && (cfg.showDatasetMaximumValueLine || cfg.showDatasetMinimumValueLine) ? '12%' : 0,
      afterBuildTicks: (scale: Scale) => {
        if (!showScale) scale.ticks = [scale.min, (scale.min + scale.max) / 2, scale.max].map(value => ({ value }));
      },
      border: { display: false },
      grid: { display: true, drawTicks: showScale, color: this.theme().contrastDimmer }
    };
    if (cfg.verticalChart) {
      this.lineChartOptions.scales = {
        y: {
          type: "realtime",
          display: cfg.showTimeScale,
          position: cfg.verticalChart ? "right" : "left",
          suggestedMin: undefined,
          suggestedMax: undefined,
          title: {
            display: true,
            text: `Last ${datasetConfig.period} ${datasetConfig.timeScaleFormat}`,
            align: "center",
            color: this.colors().dim
          },
          time: {
            unit: datasetConfig.timeScaleFormat as TimeUnit,
            minUnit: "second",
            round: "second",
            displayFormats: {
              // eslint-disable-next-line no-useless-escape
              hour: `k:mm\''`,
              // eslint-disable-next-line no-useless-escape
              minute: `mm\''`,
              second: `ss"`,
              millisecond: "SSS"
            },
          },
          ticks: {
            autoSkip: true,
            color: this.colors().dim,
            major: {
              enabled: true
            }
          },
          grid: { display: false }
        },
        x: {
          type: "linear",
          display: true,
          position: cfg.verticalChart ? "top" : "bottom",
          ...limits,
          beginAtZero: cfg.startScaleAtZero,
          reverse: cfg.inverseYAxis,
          title: {
            display: false,
            text: "Value Axis",
            align: "center",
            color: this.colors().dim
          },
          ticks: {
            display: cfg.showYScale,
            padding: scaleNumbersPadding,
            maxTicksLimit: 8,
            precision: cfg.numDecimal,
            color: this.colors().dim,
            major: {
              enabled: true,
            }
          },
          ...valueLines
        }
      }
    } else {
      this.lineChartOptions.scales = {
        x: {
          type: "realtime",
          display: cfg.showTimeScale,
          title: {
            display: true,
            text: `Last ${datasetConfig.period} ${datasetConfig.timeScaleFormat}`,
            align: "center",
            color: this.colors().dim
          },
          time: {
            unit: datasetConfig.timeScaleFormat as TimeUnit,
            minUnit: "second",
            round: "second",
            displayFormats: {
              // eslint-disable-next-line no-useless-escape
              hour: `k:mm\''`,
              // eslint-disable-next-line no-useless-escape
              minute: `mm\''`,
              second: `ss"`,
              millisecond: "SSS"
            },
          },
          ticks: {
            autoSkip: true,
            color: this.colors().dim,
            major: {
              enabled: true
            }
          },
          grid: { display: false }
        },
        y: {
          display: true,
          position: "right",
          ...limits,
          beginAtZero: cfg.startScaleAtZero,
          reverse: cfg.inverseYAxis,
          title: {
            display: false,
            text: "Value Axis",
            align: "center",
            color: this.colors().dim
          },
          ticks: {
            display: cfg.showYScale,
            padding: scaleNumbersPadding,
            maxTicksLimit: 8,
            precision: cfg.numDecimal,
            color: this.colors().dim,
            major: {
              enabled: true,
            }
          },
          ...valueLines
        }
      }
    }
    // Room for the mark on the current value, at the edge where the time scale starts. All of it without a scale: nothing
    // else then keeps it from the edge of the canvas, which would cut its halo.
    const room = showScale ? 8 : CURRENT_POINT_RADIUS;
    this.lineChartOptions.layout = {
      padding: ({ chart }) => ({ [cfg.verticalChart ? 'top' : 'right']: Math.ceil(room * drawingScale(chart)) })
    };
    this.lineChartOptions.plugins = {
      // The label and current value are in the HTML header (see the template).
      annotation: {
        annotations: {
          averageLine: {
            type: 'line',
            scaleID: cfg.verticalChart ? 'x' : 'y',
            ...this.averageShown(cfg),
            borderDash: [3, 6],
            borderWidth: 2,
            borderColor: this.theme().contrastDim,
            drawTime: 'afterDatasetsDraw',
            label: {
              display: true,
              content: () => this.lastAverageValue === null ? '' : formatNumber(this.lastAverageValue, this.config().numDecimal ?? 1),
              position: 'start',
              padding: { x: 8, y: 3 },
              borderRadius: 14,
              font: ({ chart }) => ({ size: 18 * drawingScale(chart), weight: 'bold' }),
              color: this.theme().cardColor,
              backgroundColor: this.theme().contrastDim
            }
          }
        }
      },
      // Every fill goes under both lines.
      filler: { drawTime: 'beforeDatasetsDraw' },
      legend: {
        display: false
      },
       streaming: {
        duration: (this.dataSourceInfo?.maxDataPoints ?? 0) * (this.dataSourceInfo?.sampleTime ?? 0),
        delay: this.dataSourceInfo?.sampleTime ?? 0,
        frameRate: datasetConfig.timeScaleFormat === "day" ? 5 : datasetConfig.timeScaleFormat === "hour" ? 8 : datasetConfig.timeScaleFormat === "minute" ? 15 : 30,
       }
    }
  }

  /** The average line's place, and whether it shows: as chosen, once there is an average. */
  private averageShown(cfg: DataChartConfig): { display: boolean, value: number } {
    return { display: cfg.showDatasetAverageValueLine && this.lastAverageValue !== null, value: this.lastAverageValue ?? 0 };
  }

  private createDatasets(cfg: DataChartConfig): void {
    this.lineChartData.datasets = shownSeries(cfg).map(series => ({ label: series, data: [], ...COMMON_STYLE }));
    this.styleDatasets(cfg);
  }

  /** The place, the points or stroke, and the colours of each line. */
  private styleDatasets(cfg: DataChartConfig): void {
    const { color } = this.colors();
    const main = mainSeries(cfg);
    shownSeries(cfg).forEach((series, i) => {
      const mainLine = cfg.colorSeriesByZone ? zoneLineColor(color, this.zones(), this.theme()) : color;
      const line = series === main ? mainLine : withAlpha(color, 0.55);
      Object.assign(this.lineChartData.datasets[i], {
        ...lineStyle(cfg, series),
        borderColor: line,
        backgroundColor: gradientFill(color, { curve: 0.5, edge: 0.02 }),
        // One colour while the points are hidden: Chart.js would resolve the other for each of them.
        pointBackgroundColor: cfg.showDataPoints ? line : color,
        pointBorderColor: color
      });
    });
  }

  private startStreaming(): void {
    if (!this.config().datachartPath) return;
    this.dsServiceSub?.unsubscribe();
    // A new stream (another path or unit, or the chart built again) starts without a reading until its first point.
    this.lastPoint.set(null);
    // Through the data directive: the dataset's staleness reaches the widget's stale indicator.
    this.dsServiceSub = this.streams.observeDataset(this.id(), dsPointOrBatch => {
      if (!this.chart) return;
      const cfg = this.config();
      const points = Array.isArray(dsPointOrBatch) ? dsPointOrBatch : [dsPointOrBatch];
      shownSeries(cfg).forEach((series, i) => this.chart?.data.datasets[i]?.data.push(...this.transformDatasetRows(points, series)));
      const last = points.at(-1);
      if (last) this.applyTitleAndAnnotationValues(last, cfg);
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    });
  }

  private applyTitleAndAnnotationValues(point: IDatasetServiceDatapoint, cfg: DataChartConfig): void {
    if (!this.chart) {
      return;
    }

    this.lastPoint.set(point);
    this.lastAverageValue = this.inUnit(point.data.lastAverage);

    const line = (this.chart.options.plugins as unknown as AnnPlugin).annotation?.annotations?.['averageLine'];
    if (line) Object.assign(line, this.averageShown(cfg));
  }

  /** A value of the dataset in the unit of the chart, null when it gives no number. */
  private inUnit(value: number | null | undefined): number | null {
    const converted = value == null ? null : this.unitsService.convertToUnit(this.config().convertUnitTo ?? '', value);
    return converted != null && Number.isFinite(converted) ? converted : null;
  }

  private transformDatasetRows(rows: IDatasetServiceDatapoint[], series: Series): IDataSetRow[] {
    const cfg = this.config();
    const convert = (v: number) => convertedOr(this.unitsService.convertToUnit(cfg.convertUnitTo ?? '', v), cfg.convertUnitTo, v);
    const verticalChart = cfg.verticalChart === true;
    const average = ({ sma, lastAverage }: IDatasetServiceDatapoint['data']) =>
      ({ sma, avg: lastAverage })[cfg.datasetAverageArray];

    return rows.map(({ timestamp, data }) => {
      const value = convert((series === 'value' ? undefined : average(data)) ?? data.value);
      return verticalChart ? { x: value, y: timestamp } : { x: timestamp, y: value };
    });
  }

  ngOnDestroy(): void {
    this.dsServiceSub?.unsubscribe();
    this.chart?.destroy();
  }
}

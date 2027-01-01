import { AfterViewInit, Component, DestroyRef, ElementRef, OnDestroy, OnInit, computed, effect, inject, model, signal, untracked, viewChild, Signal, linkedSignal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { toSignal } from '@angular/core/rxjs-interop';
import { Chart, ChartConfiguration, ChartDataset, Color, LegendItem } from 'chart.js';
import 'chartjs-adapter-date-fns';
import { IWidget } from '../../../core/interfaces/widgets-interface';
import type { WidgetPath } from '../../../core/widget/widget-config';
import { IKipSeriesDefinition } from '../../../core/contracts/kip-series-contract';
import {
  describeElectricalDualAxisSeries,
  getAxisConfigsForWidget,
  getElectricalWidgetChartMeta,
  IDualAxisSeriesDescriptor,
  resolveDualAxisWidgetTypeFromDatasets,
  TDualAxisMetric,
  TDualAxisWidgetType,
  transformDualAxisMetricValue
} from './electrical-history-chart.contract';
import { ThemeService, ITheme } from '../../../core/theme/theme.service';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { UnitsService } from '../../../core/data/units.service';
import { convertedOr } from '../../../core/data/inverse-units';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { historyPath } from '../../../core/contracts/kip-series-contract';
import { THistoryPeriod, WidgetHistorySeriesService } from '../../../core/history/widget-history-series.service';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { FormsModule} from '@angular/forms';

interface ChartPoint {
  x: number;
  /** Null: a gap in the line. */
  y: number | null;
}
type HistoryChartDataset = ChartDataset<'line', ChartPoint[]>;

/****
 * Dialog payload used by WidgetHistoryChartDialogComponent.
 */
export interface IWidgetHistoryChartDialogData {
  title: string;
  widget: IWidget;
  seriesDefinitions: IKipSeriesDefinition[];
}

@Component({
  selector: 'widget-history-chart-dialog',
  imports: [ MatDialogModule, MatButtonToggleModule, MatButtonModule, MatIconModule, FormsModule],
  templateUrl: './widget-history-chart-dialog.component.html',
  styleUrl: './widget-history-chart-dialog.component.scss',
})
export class WidgetHistoryChartDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly widgetHistory = inject(WidgetHistorySeriesService);
  private readonly themeService = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly units = inject(UnitsService);
  /** A session that may not change data records no history of its own dashboards: an empty chart says so. */
  protected readonly canWrite = inject(AuthenticationService).canWrite;
  public readonly data = inject<IWidgetHistoryChartDialogData>(MAT_DIALOG_DATA);

  protected readonly chartCanvas = viewChild<ElementRef<HTMLCanvasElement>>('historyCanvas');

  private theme = toSignal(this.themeService.cssThemeColorRoles$, { requireSync: true }) as Signal<ITheme>;

  protected loading = signal<boolean>(true);
  protected error = signal<string | null>(null);
  protected datasetCount = signal<number>(0);
  /**
   * The period buttons show once the chart has had data: with no history at all, they change nothing. They then stay,
   * so a period without data can be left for another.
   */
  protected readonly hasShownData = linkedSignal<number, boolean>({
    source: () => this.datasetCount(),
    computation: (count, previous) => (previous?.value ?? false) || count > 0
  });
  protected selectedPeriod = model<THistoryPeriod>('PT1H');
  protected readonly hasNoData = computed<boolean>(() => !this.loading() && !this.error() && this.datasetCount() === 0);
  private chart: Chart<'line'> | null = null;
  private viewReady = false;
  private pendingDatasets: HistoryChartDataset[] = [];
  private dualAxisDescriptorCache = new Map<string, IDualAxisSeriesDescriptor | null>();

  constructor() {
    effect(() => {
      const canvas = this.chartCanvas();
      const isLoading = this.loading();
      const count = this.datasetCount();

      if (!canvas || isLoading || count <= 0) {
        return;
      }

      untracked(() => {
        this.tryRenderChart();
      });
    });
  }

  /**
   * Loads and renders historical datasets for all provided series definitions.
   *
   * @returns {Promise<void>} Promise that resolves when loading/render pipeline completes.
   *
   * @example
   * await this.loadHistoryDatasets();
   */
  public async loadHistoryDatasets(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.dualAxisDescriptorCache.clear();

    try {
      const querySeriesDefinitions = await this.resolveQueryableSeriesDefinitions();
      const datasets = await Promise.all(
        querySeriesDefinitions.map((series, index) => this.buildDatasetForSeries(series, index))
      );

      this.pendingDatasets = datasets.filter((dataset): dataset is HistoryChartDataset => !!dataset);
      this.datasetCount.set(this.pendingDatasets.length);
      this.tryRenderChart();
    } catch (error) {
      console.error('[WidgetHistoryChartDialogComponent] Failed to load widget history datasets:', error);
      this.error.set('Unable to load historical data for this widget.');
      this.pendingDatasets = [];
      this.datasetCount.set(0);
    } finally {
      this.loading.set(false);
      queueMicrotask(() => {
        this.tryRenderChart();
      });
    }
  }

  /**
   * Angular lifecycle hook that starts history loading and registers destroy cleanup.
   *
   * @returns {void}
   *
   * @example
   * component.ngOnInit();
   */
  public ngOnInit(): void {
    void this.loadHistoryDatasets();

    this.destroyRef.onDestroy(() => {
      this.chart?.destroy();
      this.chart = null;
    });
  }

  /**
   * Angular lifecycle hook invoked after template view initialization.
   * Marks the chart canvas as ready for Chart.js rendering.
   *
   * @returns {void}
   *
   * @example
   * component.ngAfterViewInit();
   */
  public ngAfterViewInit(): void {
    this.onCanvasReady();
  }

  /**
   * Angular lifecycle hook that destroys the chart instance.
   *
   * @returns {void}
   *
   * @example
   * component.ngOnDestroy();
   */
  public ngOnDestroy(): void {
    this.chart?.destroy();
    this.chart = null;
  }

  /**
   * Marks the dialog view as ready and attempts rendering once canvas exists.
   *
   * @returns {void}
   *
   * @example
   * this.onCanvasReady();
   */
  public onCanvasReady(): void {
    this.viewReady = true;
    this.tryRenderChart();
  }

  private async buildDatasetForSeries(series: IKipSeriesDefinition, index: number): Promise<HistoryChartDataset | null> {
    const dualAxisSeries = this.describeDualAxisSeries(series.path);
    const convertUnitTo = this.resolveConvertUnitTo(series.path);
    const datapoints = await this.widgetHistory.valuesOf(series, this.selectedPeriod());
    if (!datapoints.length) {
      return null;
    }

    // Apply conversion based on dual-axis metric metadata first, then optional widget-level override.
    const chartPoints = datapoints.map(point => {
      let y = point.value;
      if (y !== null) {
        if (dualAxisSeries) {
          y = transformDualAxisMetricValue(dualAxisSeries, y);
        } else if (convertUnitTo) {
          y = convertedOr(this.units.convertToUnit(convertUnitTo, y), convertUnitTo, y);
        }
      }
      return { x: point.timestamp, y };
    });

    const color = this.resolveSeriesColor(index, dualAxisSeries);

    const sourceLabel = series.source ? ` (${series.source})` : '';

    return {
      label: `${historyPath(series.path)}${sourceLabel}`,
      data: chartPoints,
      borderColor: color,
      backgroundColor: color,
      pointRadius: 0,
      borderWidth: 2,
      tension: 0.25,
      yAxisID: dualAxisSeries?.axisId ?? 'y',
      borderDash: this.isDualAxisDashedSeries(dualAxisSeries) ? [6, 4] : undefined,
      fill: false
    };
  }

  private describeDualAxisSeries(path: string | null | undefined): IDualAxisSeriesDescriptor | null {
    const normalizedPath = historyPath(path);
    if (!normalizedPath.length) {
      return null;
    }

    if (this.dualAxisDescriptorCache.has(normalizedPath)) {
      return this.dualAxisDescriptorCache.get(normalizedPath) ?? null;
    }

    const descriptor = describeElectricalDualAxisSeries(normalizedPath);
    this.dualAxisDescriptorCache.set(normalizedPath, descriptor);
    return descriptor;
  }

  private resolveSeriesColor(index: number, dualAxisSeries: IDualAxisSeriesDescriptor | null): string {
    const palette = this.getSeriesPalette();
    if (!dualAxisSeries) {
      return palette[index % palette.length];
    }

    return this.getDualAxisMetricColor(dualAxisSeries.widgetType, dualAxisSeries.metric);
  }

  private getSeriesPalette(): string[] {
    const configColorKey = this.data.widget?.config?.color || 'blue';
    const preferredColor = this.resolveThemeColor(configColorKey);
    let palette = [
      this.theme().green,
      this.theme().orange,
      this.theme().pink,
      this.theme().purple,
      this.theme().yellow,
      this.theme().grey,
      this.theme().blue,
      this.theme().contrast
    ];

    const existingIndex = palette.findIndex(color => color?.toLowerCase() === preferredColor.toLowerCase());
    if (existingIndex !== -1) {
      palette = [palette[existingIndex], ...palette.slice(0, existingIndex), ...palette.slice(existingIndex + 1)];
    } else {
      palette = [preferredColor, ...palette];
    }

    return palette;
  }

  private resolveThemeColor(colorKey: string): string {
    const themeColor = this.theme()[colorKey as keyof ReturnType<typeof this.theme>];
    return typeof themeColor === 'string' && themeColor.length > 0 ? themeColor : colorKey;
  }

  private isDualAxisDashedSeries(descriptor: IDualAxisSeriesDescriptor | null): boolean {
    if (!descriptor) return false;

    // Stroke style is series-based: entity #1 solid, entity #2 dashed, etc.
    const entityIndex = this.getDualAxisEntityOrderIndex(descriptor.entityId, descriptor.widgetType);
    return entityIndex % 2 === 1;
  }

  private getDualAxisEntityOrderIndex(entityId: string, widgetType: TDualAxisWidgetType): number {
    const orderedEntityIds: string[] = [];

    this.data.seriesDefinitions.forEach(series => {
      const descriptor = this.describeDualAxisSeries(series.path);
      if (!descriptor || descriptor.widgetType !== widgetType || orderedEntityIds.includes(descriptor.entityId)) {
        return;
      }

      orderedEntityIds.push(descriptor.entityId);
    });

    const resolvedIndex = orderedEntityIds.indexOf(entityId);
    return resolvedIndex >= 0 ? resolvedIndex : 0;
  }

  private getDualAxisMetricColor(widgetType: TDualAxisWidgetType, metric: TDualAxisMetric): string {
    const palette = this.getSeriesPalette();
    const metricOrder = getElectricalWidgetChartMeta(widgetType).metricOrder;
    const metricIndex = metricOrder.indexOf(metric);
    const safeIndex = metricIndex >= 0 ? metricIndex : 0;
    return palette[safeIndex % palette.length];
  }

  private async resolveQueryableSeriesDefinitions(): Promise<IKipSeriesDefinition[]> {
    const expandedSeries: IKipSeriesDefinition[] = [];

    for (const series of this.data.seriesDefinitions) {
      const concreteSeries = await this.widgetHistory.concreteSeries(series, this.selectedPeriod());
      expandedSeries.push(...concreteSeries);
    }

    return this.sortExpandedSeries(expandedSeries);
  }

  /**
   * Sorts dual-axis series by entity id first (preserves entity grouping),
   * then by the metric position defined in dualAxisMetricOrder (primary before secondary).
   * Non-dual-axis series are left at the end in their original relative order.
   */
  private sortExpandedSeries(series: IKipSeriesDefinition[]): IKipSeriesDefinition[] {
    const hasDualAxis = series.some(s => this.describeDualAxisSeries(s.path) !== null);
    if (!hasDualAxis) {
      return series;
    }

    return [...series].sort((a, b) => {
      const descA = this.describeDualAxisSeries(a.path);
      const descB = this.describeDualAxisSeries(b.path);

      if (!descA && !descB) return 0;
      if (!descA) return 1;
      if (!descB) return -1;

      if (descA.entityId !== descB.entityId) {
        return descA.entityId.localeCompare(descB.entityId);
      }

      const orderA = getElectricalWidgetChartMeta(descA.widgetType).metricOrder.indexOf(descA.metric);
      const orderB = getElectricalWidgetChartMeta(descB.widgetType).metricOrder.indexOf(descB.metric);
      return orderA - orderB;
    });
  }

  private tryRenderChart(): void {
    if (!this.viewReady) {
      return;
    }

    if (!this.pendingDatasets.length) {
      this.chart?.destroy();
      this.chart = null;
      return;
    }

    const canvas = this.chartCanvas();
    if (!canvas) {
      return;
    }

    this.chart?.destroy();

    const unitLabel = this.getPrimaryAxisUnitLabel();

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        datasets: this.pendingDatasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        parsing: false,
        interaction: {
          mode: 'nearest',
          intersect: false,
          axis: 'x'
        },
        scales: {
          x: {
            type: 'time',
            time: {
              tooltipFormat: 'PPpp',
              displayFormats: {
                second: 'HH:mm:ss',
                minute: 'HH:mm',
                hour: 'HH:mm',
                day: 'MMM d',
                week: 'MMM d',
                month: 'MMM yyyy'
              },
              unit: 'minute',
              minUnit: 'second'


            },
            ticks: {
              color: this.theme().contrastDim,
            },
            grid: {
              color: this.theme().contrastDimmer
            }
          },
          ...this.buildYScales(unitLabel)
        },
        plugins: {
          legend: {
            labels: {
              color: this.theme().contrastDim,
              generateLabels: chart => this.buildLegendLabels(chart)
            }
          },
          tooltip: {
            boxWidth: 15,
            boxHeight: 15,
            bodyFont: {
              size: 14
            },
            multiKeyBackground: 'rgba(0, 0, 0, 0)',
            callbacks: {
              labelColor: tooltipItem => {
                const legendItem = this.getLegendItemForDataset(tooltipItem.chart, tooltipItem.datasetIndex);
                const borderDash = Array.isArray(legendItem?.lineDash) && legendItem.lineDash.length >= 2
                  ? [legendItem.lineDash[0], legendItem.lineDash[1]] as [number, number]
                  : undefined;

                return {
                  borderColor: (legendItem?.strokeStyle ?? this.theme().contrast) as string,
                  backgroundColor: 'rgba(0, 0, 0, 0)',
                  borderWidth: 2,
                  borderRadius: 0,
                  borderDash
                };
              }
            }
          }
        }
      }
    };

    this.chart = new Chart(canvas.nativeElement.getContext('2d')!, config);
  }

  private getPrimaryAxisUnitLabel(): string {
    const convertUnitTo = this.resolveConvertUnitTo();

    return this.getUnitsLabel(convertUnitTo);
  }

  private getWidgetPathConfig(widget: IWidget | null | undefined, pathKey: string): WidgetPath | undefined {
    return widget?.config?.paths?.[pathKey];
  }

  private resolveConvertUnitTo(rawPath?: string): string | null {
    const widgetConfig = this.data.widget?.config;
    if (!widgetConfig) {
      return null;
    }

    if (widgetConfig.paths) {
      if (rawPath) {
        for (const key of Object.keys(widgetConfig.paths)) {
          const pathCfg = this.getWidgetPathConfig(this.data.widget, key);
          if (pathCfg?.path === rawPath && pathCfg.convertUnitTo) {
            return pathCfg.convertUnitTo;
          }
        }
      }

      const firstPathKey = Object.keys(widgetConfig.paths)[0];
      const firstPathCfg = firstPathKey ? this.getWidgetPathConfig(this.data.widget, firstPathKey) : undefined;
      if (firstPathCfg?.convertUnitTo) {
        return firstPathCfg.convertUnitTo;
      }
    }

    return widgetConfig.convertUnitTo ?? null;
  }

  private buildYScales(unitLabel: string): NonNullable<NonNullable<ChartConfiguration<'line'>['options']>['scales']> {
    const dualAxisWidgetType = this.resolveDualAxisWidgetType();
    if (!dualAxisWidgetType) {
      return {
        y: {
          ticks: {
            color: this.theme().contrastDim
          },
          grid: {
            color: this.theme().contrastDimmer
          },
          title: {
            display: !!unitLabel,
            text: unitLabel ? `${unitLabel}` : '',
            color: this.theme().contrastDim
          }
        }
      };
    }

    const axisConfigs = getAxisConfigsForWidget(dualAxisWidgetType);
    const scales: Record<string, unknown> = {};

    axisConfigs.forEach(axisConfig => {
      const axisMetric = this.resolvePrimaryMetricForAxis(dualAxisWidgetType, axisConfig.axisId);
      const axisColor = axisMetric
        ? this.getDualAxisMetricColor(dualAxisWidgetType, axisMetric)
        : this.theme().contrastDim;

      scales[axisConfig.axisId] = {
        type: 'linear',
        position: axisConfig.position,
        ...(axisConfig.min != null ? { min: axisConfig.min } : {}),
        ...(axisConfig.max != null ? { max: axisConfig.max } : {}),
        ticks: {
          color: this.theme().contrastDim,
          callback: (value: number | string) => this.formatAxisTick(Number(value), axisConfig.tickSuffix)
        },
        grid: {
          color: this.theme().contrastDimmer,
          ...(axisConfig.drawOnChartArea === false ? { drawOnChartArea: false } : {})
        },
        title: {
          display: true,
          text: axisConfig.title,
          color: axisColor
        }
      };
    });

    return scales as NonNullable<NonNullable<ChartConfiguration<'line'>['options']>['scales']>;
  }

  private resolvePrimaryMetricForAxis(widgetType: TDualAxisWidgetType, axisId: string): TDualAxisMetric | null {
    const widgetMeta = getElectricalWidgetChartMeta(widgetType);
    const metric = widgetMeta.metricOrder.find(metricName => widgetMeta.metrics[metricName]?.axisId === axisId);
    return metric ?? null;
  }

  private formatAxisTick(value: number, unit: string): string {
    const text = formatNumber(value, 6, { trim: true });
    return unit === '%' ? `${text}%` : `${text} ${unit}`;
  }

  private buildLegendLabels(chart: Chart): LegendItem[] {
    return Chart.defaults.plugins.legend.labels.generateLabels(chart).map(label => {
      const dataset = label.datasetIndex != null
        ? chart.data.datasets[label.datasetIndex] as HistoryChartDataset
        : null;
      const borderDash = Array.isArray(dataset?.borderDash)
        ? dataset.borderDash.filter((value): value is number => typeof value === 'number')
        : [];
      return {
        ...label,
        fillStyle: 'transparent' as Color,
        lineDash: borderDash
      };
    });
  }

  private getLegendItemForDataset(chart: Chart, datasetIndex: number): LegendItem | null {
    return this.buildLegendLabels(chart).find(label => label.datasetIndex === datasetIndex) ?? null;
  }

  private resolveDualAxisWidgetType(): TDualAxisWidgetType | null {
    return resolveDualAxisWidgetTypeFromDatasets(
      this.data.widget?.type,
      this.pendingDatasets.map(dataset => typeof dataset.yAxisID === 'string' ? dataset.yAxisID : null)
    );
  }

  protected setPeriod(period: THistoryPeriod): void {
    this.selectedPeriod.set(period);
    void this.loadHistoryDatasets();
  }

  /**
   * Returns a display label for the y-axis unit, based on widget config.
   * @param unit The convertUnitTo string
   * @returns string label for axis
   */
  private getUnitsLabel(unit: string | null | undefined): string {
    if (!unit) return '';
    switch (unit) {
      case 'percent':
      case 'percentraw':
        return '%';
      case 'latitudeMin':
        return 'latitude in minutes';
      case 'latitudeSec':
        return 'latitude in secondes';
      case 'longitudeMin':
        return 'longitude in minutes';
      case 'longitudeSec':
        return 'longitude in secondes';
      default:
        return unit;
    }
  }
}

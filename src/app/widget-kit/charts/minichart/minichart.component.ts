import { Component, OnDestroy, ElementRef, viewChild, inject, effect, NgZone, input, untracked } from '@angular/core';
import { DatasetStreamService, IDatasetServiceDatapoint, IDatasetServiceDataSourceInfo } from '../../../core/services/dataset-stream.service';
import { IDatasetServiceDatasetConfig } from '../../../core/services/dataset-stream.service';
import { Subscription } from 'rxjs';
import { ITheme } from '../../../core/services/app-service';
import { UnitsService } from '../../../core/services/units.service';

import { Chart, ChartConfiguration, ChartData, ScriptableContext, TimeUnit } from 'chart.js';
import 'chartjs-adapter-date-fns';

interface IChartColors {
  valueLine: string,
  valueFill: string,
  averageLine: string,
  averageChartLine: string,
  chartLabel: string,
  chartValue: string
}
interface IDataSetRow {
  x: number,
  y: number
}

type AverageDatasetType = 'sma' | 'ema' | 'dema' | 'avg';

@Component({
  selector: 'minichart',
  imports: [],
  templateUrl: './minichart.component.html',
  styleUrls: ['./minichart.component.scss'],
})
export class MinichartComponent implements OnDestroy {
  protected readonly theme = input.required<ITheme>();
  public color: string | null = null;
  public dataPath: string | null = null;
  public dataSource: string | null = null;
  public convertUnitTo: string | null = null;
  public numDecimal: number | null = null;
  public yScaleMin: number | null = null;
  public yScaleMax: number | null = null;
  public inverseYAxis = false;
  public verticalChart: boolean | null = null;
  public datasetUUID: string | null = null;
  protected unitsService = inject(UnitsService);
  private readonly dsService = inject(DatasetStreamService);
  private readonly ngZone = inject(NgZone);
  readonly widgetDataChart = viewChild('widgetDataChart', { read: ElementRef });
  public lineChartData: ChartData<'line', { x: number, y: number }[]> = {
    datasets: []
  };
  public lineChartOptions: NonNullable<ChartConfiguration<'line', IDataSetRow[]>['options']> = {
    parsing: false,
    datasets: {
      line: {
        pointRadius: 0, // disable for all `'line'` datasets
        pointHoverRadius: 0, // disable for all `'line'` datasets
        tension: 0.4,
      }
    },
    animations: {
      tension: {
        easing: "easeInOutCubic"
      }
    }
  }
  public readonly lineChartType = 'line' as const;
  private chart: Chart<'line', IDataSetRow[]> | null = null;
  private dsServiceSub: Subscription | null = null;
  private datasetConfig: IDatasetServiceDatasetConfig | null = null;
  private dataSourceInfo: IDatasetServiceDataSourceInfo | null = null;
  private isDestroyed = false;
  private lastChartSignature: string | null = null;

  private config = {
    datasetAverageArray: 'sma' as AverageDatasetType,
    showAverageData: false,
    trackAgainstAverage: false,
    startScaleAtZero: false,
    yScaleSuggestedMin: null,
    yScaleSuggestedMax: null,
    enableMinMaxScaleLimit: false,
  };

  constructor() {
    effect(() => {
      const theme = this.theme();
      if (theme) {
        untracked(() => {
          if (this.datasetConfig) {
            this.setChartOptions();
            this.setDatasetsColors();
          }
        });
      }
    });
  }

  public startChart(): void {
    if (this.isDestroyed || !this.datasetUUID) return;
    const previousDataset = this.datasetConfig;
    this.datasetConfig = this.dsService.getDatasetConfig(this.datasetUUID) ?? null;
    this.dataSourceInfo = this.dsService.getDataSourceInfo(this.datasetUUID) ?? null;

    if (this.datasetConfig && this.dataSourceInfo) {
      const chartSignature = this.buildChartSignature();
      // A dataset started again is a new one, with a new stream: the chart follows it even with the same look.
      const sameDataset = this.datasetConfig === previousDataset;
      if (this.chart && chartSignature === this.lastChartSignature && sameDataset) {
        return;
      }

      if (this.chart) {
        this.destroyChart();
      }

      this.setChartOptions();
      this.createDatasets();
      const canvasEl = this.widgetDataChart()?.nativeElement as HTMLCanvasElement | undefined;
      const ctx = canvasEl?.getContext('2d');
      if (!ctx) return;

      this.chart = new Chart<'line', IDataSetRow[]>(ctx, {
        type: this.lineChartType,
        data: this.lineChartData,
        options: this.lineChartOptions
      });

      this.lastChartSignature = chartSignature;

      this.startStreaming();
    }
  }

  private buildChartSignature(): string {
    return [
      this.datasetUUID,
      this.dataPath,
      this.dataSource,
      this.convertUnitTo,
      this.numDecimal,
      this.yScaleMin,
      this.yScaleMax,
      this.inverseYAxis ? '1' : '0',
      this.verticalChart ? '1' : '0',
      this.color
    ].join('|');
  }

  private setChartOptions() {
    const datasetConfig = this.datasetConfig;
    const dataSourceInfo = this.dataSourceInfo;
    if (!datasetConfig || !dataSourceInfo) {
      return;
    }

    this.lineChartOptions.maintainAspectRatio = false;
    this.lineChartOptions.animation = false;
    // Flush with the tile's edges: no padding around the chart area (Chart.js adds some for the
    // line width by default).
    this.lineChartOptions.layout = { padding: 0, autoPadding: false };

    this.lineChartOptions.indexAxis = this.verticalChart ? 'y' : 'x';

    if (this.verticalChart) {
      this.lineChartOptions.scales = {
        x: {
          display: false,
          position: "right",
          suggestedMin: this.config.enableMinMaxScaleLimit ? undefined : this.numberOrUndefined(this.yScaleMin),
          suggestedMax: this.config.enableMinMaxScaleLimit ? undefined : this.numberOrUndefined(this.yScaleMax),
          min: this.config.enableMinMaxScaleLimit ? this.numberOrUndefined(this.yScaleMin) : undefined,
          max: this.config.enableMinMaxScaleLimit ? this.numberOrUndefined(this.yScaleMax) : undefined,
          beginAtZero: this.config.startScaleAtZero,
          reverse: this.inverseYAxis,
          title: {
            display: false,
            text: "Value Axis",
            align: "center"
          },
          ticks: {
            maxTicksLimit: 8,
            precision: this.numberOrUndefined(this.numDecimal),
            color: this.getThemeColors().averageChartLine,
            major: {
              enabled: true,
            }
          },
          grid: {
            display: false,
            color: this.theme().contrastDimmer
          }
        },
        y: {
          type: "realtime",
          display: false,
          title: {
            display: false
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
            autoSkip: false,
            color: this.getThemeColors().averageChartLine,
            major: {
              enabled: true
            }
          },
          grid: {
            display: false,
            color: this.theme().contrastDimmer
          }
        }
      };
    } else {
      this.lineChartOptions.scales = {
        x: {
          type: "realtime",
          display: false,
          title: {
            display: false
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
            autoSkip: false,
            color: this.getThemeColors().averageChartLine,
            major: {
              enabled: true
            }
          },
          grid: {
            display: false,
            color: this.theme().contrastDimmer
          }
        },
        y: {
          display: false,
          position: "right",
          suggestedMin: this.config.enableMinMaxScaleLimit ? undefined : this.numberOrUndefined(this.yScaleMin),
          suggestedMax: this.config.enableMinMaxScaleLimit ? undefined : this.numberOrUndefined(this.yScaleMax),
          min: this.config.enableMinMaxScaleLimit ? this.numberOrUndefined(this.yScaleMin) : undefined,
          max: this.config.enableMinMaxScaleLimit ? this.numberOrUndefined(this.yScaleMax) : undefined,
          beginAtZero: this.config.startScaleAtZero,
          reverse: this.inverseYAxis,
          title: {
            display: false,
            text: "Value Axis",
            align: "center"
          },
          ticks: {
            maxTicksLimit: 8,
            precision: this.numberOrUndefined(this.numDecimal),
            color: this.getThemeColors().averageChartLine,
            major: {
              enabled: true,
            }
          },
          grid: {
            display: false,
            color: this.theme().contrastDimmer
          }
        }
      };
    }

    this.lineChartOptions.plugins = {
      legend: {
        display: false
      },
      annotation: {
        annotations: {}
      },
       streaming: {
        duration: dataSourceInfo.maxDataPoints * dataSourceInfo.sampleTime,
        delay: dataSourceInfo.sampleTime,
        // The chart is updated as each point arrives (see startStreaming): the plugin's own update
        // only has to drop the points that left the window, once per window instead of every second.
        refresh: dataSourceInfo.maxDataPoints * dataSourceInfo.sampleTime,
        frameRate: datasetConfig.timeScaleFormat === "day" ? 5 : datasetConfig.timeScaleFormat === "hour" ? 8 : datasetConfig.timeScaleFormat === "minute" ? 15 : 30,
       }
    }
  }

  private numberOrUndefined(value: number | null): number | undefined {
    return value ?? undefined;
  }

  private createDatasets() {
    const fillDirection = this.lineChartOptions.scales?.y?.reverse ? 'start' : true;
    this.lineChartData.datasets = [];
    this.lineChartData.datasets.push(
      {
        label: 'Value',
        data: [],
        order: 0,
        parsing: false,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        borderWidth: 3,
        fill: fillDirection,
      }
    );

    this.lineChartData.datasets.push(
      {
        label: 'Average',
        data: [],
        order: 1,
        parsing: false,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        borderWidth: 3,
        fill: fillDirection,
      }
    );

    this.setDatasetsColors();
  }

  private setDatasetsColors(): void {
    const fillColor = this.getThemeColors().chartValue;
    this.lineChartData.datasets.forEach((dataset) => {
      dataset.borderColor = this.getThemeColors().averageLine;
      // Fill from the widget colour itself (the dim fill shade is too dark to fade from).
      dataset.backgroundColor = this.gradientFill(fillColor);
      // Points are hidden: a static colour keeps their options shared, instead of resolving the
      // scriptable fill (point colours default to the dataset's backgroundColor) for every point.
      dataset.pointBackgroundColor = fillColor;
    });
  }

  /**
   * Area fill that fades out away from the line: the colour at 35% at the curve's furthest point
   * from the fill edge, fading to 2% at that edge (the bottom of a horizontal chart, the
   * scale's minimum side of a vertical one). Chart.js' scriptable colour: the gradient is built once
   * per update and reused while the chart area, the value scale and the data stay the same.
   */
  private gradientFill(color: string): (ctx: ScriptableContext<'line'>) => CanvasGradient | string {
    const channels = colorChannels(color);
    let cacheKey = '';
    let cached: CanvasGradient | string = color;
    return (ctx: ScriptableContext<'line'>) => {
      const chart = ctx.chart;
      const vertical = chart.options.indexAxis === 'y';
      const scale = chart.scales[vertical ? 'x' : 'y'];
      const area = chart.chartArea;
      if (!area || !scale || !channels) return color;
      const rows = (ctx.dataset?.data ?? []) as unknown as IDataSetRow[];
      const first = rows[0];
      const last = rows[rows.length - 1];
      const key = [area.left, area.top, area.right, area.bottom, scale.min, scale.max, vertical ? 1 : 0,
        rows.length, vertical ? first?.y : first?.x, vertical ? last?.y : last?.x].join('|');
      if (key === cacheKey) return cached;
      cacheKey = key;
      cached = color;

      // From the curve's furthest point from the fill edge to that edge, so the fade spans the
      // filled area whatever its height. The fill ends at the bottom of a horizontal chart (also
      // with an inverted scale), and at the scale's minimum side of a vertical one.
      const to = vertical ? scale.getPixelForValue(scale.min) : area.bottom;
      // Pixels follow values monotonically: the furthest point is the lowest or the highest value.
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (const row of rows) {
        const v = vertical ? row?.x : row?.y;
        if (!Number.isFinite(v)) continue;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (!Number.isFinite(to) || min > max) return cached;
      const pxMin = scale.getPixelForValue(min);
      const pxMax = scale.getPixelForValue(max);
      const from = Math.abs(pxMax - to) >= Math.abs(pxMin - to) ? pxMax : pxMin;
      if (!Number.isFinite(from) || from === to) return cached;
      const [r, g, b] = channels;
      const gradient = vertical
        ? chart.ctx.createLinearGradient(from, 0, to, 0)
        : chart.ctx.createLinearGradient(0, from, 0, to);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.35)`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.02)`);
      cached = gradient;
      return gradient;
    };
  }

  private getThemeColors(): IChartColors {
    const widgetColor = this.color;
    const colors: IChartColors = {
      valueLine: '',
      valueFill: '',
      averageLine: '',
      averageChartLine: '',
      chartLabel: '',
      chartValue: ''
    };

    switch (widgetColor) {
      case "contrast":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().contrastDimmer;
          colors.valueFill = this.theme().contrastDimmer;
          colors.averageLine = this.theme().contrast;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().contrast;
          colors.valueFill = this.theme().contrast;
          colors.averageLine = this.theme().contrastDimmer;
          colors.chartValue = this.theme().contrast;
        }
        colors.averageChartLine = this.theme().contrastDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "blue":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().blueDimmer;
          colors.valueFill = this.theme().blueDimmer;
          colors.averageLine = this.theme().blue;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().blue;
          colors.valueFill = this.theme().blue;
          colors.averageLine = this.theme().blueDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().blueDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "green":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().greenDimmer;
          colors.valueFill = this.theme().greenDimmer;
          colors.averageLine = this.theme().green;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().green;
          colors.valueFill = this.theme().green;
          colors.averageLine = this.theme().greenDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().greenDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "pink":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().pinkDimmer;
          colors.valueFill = this.theme().pinkDimmer;
          colors.averageLine = this.theme().pink;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().pink;
          colors.valueFill = this.theme().pink;
          colors.averageLine = this.theme().pinkDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().pinkDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "orange":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().orangeDimmer;
          colors.valueFill = this.theme().orangeDimmer;
          colors.averageLine = this.theme().orange;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().orange;
          colors.valueFill = this.theme().orange;
          colors.averageLine = this.theme().orangeDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().orangeDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "purple":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().purpleDimmer;
          colors.valueFill = this.theme().purpleDimmer;
          colors.averageLine = this.theme().purple;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().purple;
          colors.valueFill = this.theme().purple;
          colors.averageLine = this.theme().purpleDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().purpleDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "grey":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().greyDimmer;
          colors.valueFill = this.theme().greyDimmer;
          colors.averageLine = this.theme().grey;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().grey;
          colors.valueFill = this.theme().grey;
          colors.averageLine = this.theme().greyDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().greyDim;
        colors.chartLabel = this.theme().contrastDim;
        break;

      case "yellow":
        if (this.config.trackAgainstAverage) {
          colors.valueLine = this.theme().yellowDimmer;
          colors.valueFill = this.theme().yellowDimmer;
          colors.averageLine = this.theme().yellow;
          colors.chartValue = colors.averageLine;
        } else {
          colors.valueLine = this.theme().yellow;
          colors.valueFill = this.theme().yellow;
          colors.averageLine = this.theme().yellowDimmer;
          colors.chartValue = colors.valueFill;
        }
        colors.averageChartLine = this.theme().yellowDim;
        colors.chartLabel = this.theme().contrastDim;
        break;
    }
    return colors;
  }

  private startStreaming(): void {
    this.dsServiceSub?.unsubscribe();
    if (!this.datasetUUID || !this.chart) {
      return;
    }

    const batchThenLive$ = this.dsService.getDatasetBatchThenLiveObservable(
      this.datasetUUID
    );
    if (!batchThenLive$) {
      return;
    }

    this.dsServiceSub = batchThenLive$.subscribe(dsPointOrBatch => {
      if (this.isDestroyed || !this.chart) return;
      const chartWithCtx = this.chart as Chart<'line', IDataSetRow[]> & { ctx?: CanvasRenderingContext2D | null };
      if (!chartWithCtx.ctx) return;

      if (Array.isArray(dsPointOrBatch)) {
        // Initial batch: fill the chart with the last N points
        const valueRows = this.transformDatasetRows(dsPointOrBatch, 0);
        this.chart.data.datasets[0].data.push(...valueRows);
        if (this.config.showAverageData) {
          const avgRows = this.transformDatasetRows(dsPointOrBatch, this.config.datasetAverageArray);
          this.chart.data.datasets[1].data.push(...avgRows);
        }
      } else {
        // Live: handle new single datapoint
        const valueRow = this.transformDatasetRows([dsPointOrBatch], 0)[0];
        this.chart.data.datasets[0].data.push(valueRow);
        /* if (this.chart.data.datasets[0].data.length > this.dataSourceInfo.maxDataPoints) {
          this.chart.data.datasets[0].data.shift();
        } */

        if (this.config.showAverageData) {
          const avgRow = this.transformDatasetRows([dsPointOrBatch], this.config.datasetAverageArray)[0];
          this.chart.data.datasets[1].data.push(avgRow);
          /* if (this.chart.data.datasets[1].data.length > this.dataSourceInfo.maxDataPoints) {
            this.chart.data.datasets[1].data.shift();
          } */
        }
      }

      this.ngZone.runOutsideAngular(() => {
        if (this.isDestroyed || !this.chart) return;
        const safeChart = this.chart as Chart<'line', IDataSetRow[]> & { ctx?: CanvasRenderingContext2D | null; update: (mode?: string) => void };
        if (!safeChart.ctx) return;
        safeChart.update('none');
      });
    });
  }

  private destroyChart(): void {
    this.dsServiceSub?.unsubscribe();
    this.dsServiceSub = null;
    this.chart?.destroy();
    this.chart = null;
    this.lastChartSignature = null;
  }

  private transformDatasetRows(rows: IDatasetServiceDatapoint[], datasetType: 0 | AverageDatasetType): IDataSetRow[] {
    const convert = (v: number) =>
      this.unitsService.convertToUnit(this.convertUnitTo ?? '', v) ?? v;
    const verticalChart = this.verticalChart === true;
    const avgKey = this.config.datasetAverageArray;

    return rows.map(row => {
      if (verticalChart) {
        if (datasetType === 0) {
          return { x: convert(row.data.value), y: row.timestamp };
        } else {
          const avgMap = {
            sma: row.data.sma,
            ema: row.data.ema,
            dema: row.data.doubleEma,
            avg: row.data.lastAverage
          };
          return { x: convert(avgMap[avgKey] ?? row.data.value), y: row.timestamp };
        }
      } else {
        if (datasetType === 0) {
          return { x: row.timestamp, y: convert(row.data.value) };
        } else {
          const avgMap = {
            sma: row.data.sma,
            ema: row.data.ema,
            dema: row.data.doubleEma,
            avg: row.data.lastAverage
          };
          return { x: row.timestamp, y: convert(avgMap[avgKey] ?? row.data.value) };
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.destroyChart();
  }
}

let probeCtx: CanvasRenderingContext2D | null | undefined;

/**
 * RGB channels of a CSS colour, parsed once on a private 1x1 canvas (the canvas normalises any colour
 * to '#rrggbb' or 'rgba(r, g, b, a)'). Null when the colour can't be parsed (empty, var(...)).
 */
function colorChannels(color: string): number[] | null {
  if (!color) return null;
  if (probeCtx === undefined) {
    try {
      probeCtx = document.createElement('canvas').getContext('2d');
    } catch {
      probeCtx = null;
    }
  }
  if (!probeCtx) return null;
  // An invalid colour leaves fillStyle unchanged: reset it to a sentinel and check it moved.
  probeCtx.fillStyle = '#010203';
  probeCtx.fillStyle = color;
  const normal = String(probeCtx.fillStyle);
  if (normal === '#010203' && color.trim().toLowerCase() !== '#010203') return null;
  const channels = normal.startsWith('#')
    ? [1, 3, 5].map(i => parseInt(normal.slice(i, i + 2), 16))
    : (normal.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  return channels.length === 3 ? channels : null;
}

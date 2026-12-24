import { Component, OnDestroy, ElementRef, viewChild, inject, effect, NgZone, input, untracked, signal, computed } from '@angular/core';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { DatasetStreamService, IDatasetServiceDatapoint, IDatasetServiceDataSourceInfo } from '../../core/history/dataset-stream.service';
import { Subscription } from 'rxjs';
import { UnitsService } from '../../core/data/units.service';
import { widgetConfig } from '../../core/widget/widget-config';
import { ITheme } from '../../core/theme/theme.service';
import { IDatasetServiceDatasetConfig } from '../../core/history/dataset-stream.service';
import { timeScaleMs, type TimeScaleFormat } from '../../core/history/time-scale.util';

import { Chart, ChartConfiguration, ChartData, Plugin, Scale, ScriptableContext } from 'chart.js';
import 'chartjs-adapter-date-fns';
import { withAlpha } from '../../widget-kit/charts/gradient-fill';
import { getColors } from '../../core/theme/theme-colors.util';
import { WidgetTitleComponent } from '../../widget-kit/layout/widget-title/widget-title.component';
import { textWidthEm } from '../../core/utils/widget-text.util';
import { angleTurn, normalizeAngle } from '../../core/utils/angle.util';
import { directionBars } from './direction-bars';
import { DEFAULT_CONFIG } from './widget-windtrends-chart.config';

interface IDataSetRow {
  x: number,
  y: number,     // age in ms (computed each update), or temporary ts at insert
  ts?: number    // original timestamp in ms, used to recompute age
}

@Component({
  selector: 'widget-windtrends-chart',
  templateUrl: './widget-windtrends-chart.component.html',
  styleUrl: './widget-windtrends-chart.component.scss',
  imports: [WidgetTitleComponent]
})
export class WidgetWindTrendsChartComponent implements OnDestroy {
  // Host2 functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  // Runtime directive (merged config) provided by Host2
  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly ngZone = inject(NgZone);
  private readonly _dataset = inject(DatasetStreamService);
  private readonly streams = inject(WidgetDataDirective);
  /** Its direction dataset, as `WidgetDatasetOrchestratorService` derives it: a new one when it starts again. */
  private readonly directionDataset = computed(() => this._dataset.datasets().get(`${this.id()}-twd`));
  private readonly unitsService = inject(UnitsService);
  readonly widgetDataChart = viewChild('widgetDataChart', { read: ElementRef });
  public lineChartData: ChartData<'line', { x: number, y: number }[]> = {
    datasets: []
  };
  public lineChartOptions: NonNullable<ChartConfiguration<'line', IDataSetRow[]>['options']> = {
    parsing: false,
    datasets: {
      line: {
        pointRadius: 0,
        pointHoverRadius: 0,
        tension: 0.3,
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
  private _dsDirectionSub: Subscription | null = null;
  private _dsSpeedSub: Subscription | null = null;
  /** Middle of the direction axis: the average. */
  private directionCenter: number | null = null;
  /** Pending coalesced chart recompute+repaint frame id (one per animation frame across both streams). */
  private _chartUpdateRafId: number | null = null;
  private datasetConfig: IDatasetServiceDatasetConfig | null = null;
  private dataSourceInfo: IDatasetServiceDataSourceInfo | null = null;
  /** Text on the canvas uses the app font. */
  private readonly fontFamily = 'Roboto, sans-serif';
  /**
   * Font size for a full-width chart (about 500 px), scaled down with narrower charts, gently
   * (square root of the width ratio) so labels stay readable in small tiles. No minimum.
   */
  private fontPx(full: number): number {
    const width = this.chart?.width ?? 500;
    return Math.max(1, Math.round(Math.min(full, full * Math.sqrt(width / 500))));
  }

  /** Time axis labels: as for fontPx, and small enough that the three of them fit the chart height. */
  private yTickFontPx(): number {
    const height = this.chart?.chartArea?.height ?? 500;
    return Math.max(1, Math.min(this.fontPx(17), Math.round(height / 4)));
  }

  /** Font size for the top axis labels: as for fontPx, and small enough that the three labels of a half never overlap. */
  private axisFontPx(): number {
    const spacing = (this.chart?.chartArea?.width ?? 500) / 4;
    const fit = spacing * 0.9 / textWidthEm('888°', 'bold');
    return Math.max(1, Math.min(this.fontPx(19), Math.round(fit)));
  }

  // Header: current true wind speed and direction (HTML, so it scales with the tile).
  protected readonly speedText = signal('--');
  protected readonly dirText = signal('--');
  /** Speed unit symbol (the datasets are in knots). */
  protected readonly speedUnit = computed(() => this.unitsService.getSymbol('knots'));

  /** Direction as shown: a true compass bearing. */
  private formatDir(degrees: number): string {
    return `${normalizeAngle(degrees).toFixed(0)}°`;
  }
  /** The recent direction (its short moving average) against the average: how far, and to which side. Null before there is data. */
  protected readonly deviation = signal<number | null>(null);
  protected readonly deviationText = computed(() => {
    const degrees = this.deviation();
    if (degrees === null) return '';
    return `${degrees > 0 ? '+' : degrees < 0 ? '−' : ''}${Math.abs(degrees)}°`;
  });
  /**
   * Name of the widget's colour: the wind speed's. The direction is always in the contrast colour, with red and green
   * for its two sides.
   */
  protected readonly colorRole = computed(() => this.config().color);
  protected readonly speedColor = computed(() => getColors(this.colorRole(), this.theme()).color);

  /** The two average lines, their labels, the direction bars and the dots on the newest points. */
  private readonly trendsPlugin: Plugin<'line'> = {
    id: 'kipWindTrends',
    beforeDatasetsDraw: chart => {
      if (this.config().directionStyle === 'bars') this.drawDirectionBars(chart);
    },
    afterDraw: chart => {
      const { x, xSpeed } = chart.scales;
      if (!x || !xSpeed) return;
      const { contrast, contrastDim } = this.theme();
      const directionCenter = (x.min + x.max) / 2;
      const speedCenter = (xSpeed.min + xSpeed.max) / 2;
      this.drawAverageLine(chart, x.getPixelForValue(directionCenter), contrast, []);
      this.drawAverageLine(chart, xSpeed.getPixelForValue(speedCenter), contrastDim, [2, 6]);

      const ready = (chart.data.datasets[0]?.data.length ?? 0) >= 2 && (chart.data.datasets[5]?.data.length ?? 0) >= 2;
      if (!ready) {
        this.drawAcquisition(chart);
        return;
      }
      const span = `${+((x.max - x.min) / 2).toFixed(1)}°`;
      this.drawAxisLabel(chart, x.left, 'left', `−${span}`);
      this.drawAxisLabel(chart, x.getPixelForValue(directionCenter), 'center', this.formatDir(directionCenter));
      this.drawAxisLabel(chart, x.right, 'right', `+${span}`);
      this.drawAxisLabel(chart, xSpeed.getPixelForValue(speedCenter), 'center', speedCenter.toFixed(1));
      if (this.config().directionStyle === 'wave') {
        this.drawNewestDot(chart, 1);
        this.drawNewestDot(chart, 6);
      }
    }
  };

  constructor() {
    // Theme or config color changes -> restyle chart
    effect(() => {
      const theme = this.theme();
      this.config();
      if (!theme) return;
      untracked(() => {
        if (this.datasetConfig && this.chart) {
          this.setChartOptions();
          this.setDatasetsColors();
          this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
        }
      });
    });

    // Its datasets started (again, for another time scale), or the canvas is there: the chart is built for them.
    effect(() => {
      this.directionDataset();
      this.widgetDataChart();
      untracked(() => this.startWidget());
    });
  }

  private startWidget(): void {
    // Guard until canvas view is ready
    if (!this.widgetDataChart()) return;
    this.datasetConfig = this._dataset.getDatasetConfig(`${this.id()}-twd`) ?? null;
    this.dataSourceInfo = this._dataset.getDataSourceInfo(`${this.id()}-twd`) ?? null;
    if (!this.datasetConfig) return;
    this.createDatasets();
    this.updateHeaderReadings();
    this.setChartOptions();
    if (!this.chart) {
      const ctx = this.widgetDataChart()?.nativeElement.getContext('2d');
      if (!ctx) return;
      this.chart = new Chart<'line', IDataSetRow[]>(ctx, {
        type: this.lineChartType,
        data: this.lineChartData,
        options: this.lineChartOptions,
        plugins: [this.trendsPlugin]
      });
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    } else {
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    }
    this.startStreaming();
  }

  private setChartOptions() {
    const datasetConfig = this.datasetConfig;
    const dataSourceInfo = this.dataSourceInfo;
    if (!datasetConfig || !dataSourceInfo) {
      return;
    }

    this.lineChartOptions.maintainAspectRatio = false;
    this.lineChartOptions.animation = false;

    this.lineChartOptions.indexAxis = 'y';

    // Provide initial x (direction) range so ticks/center line render before data arrives
    const xDefaultMin = 0;
    const xDefaultMax = 360;
    // Provide initial xSpeed (knots) range as well
    const xsDefaultMin = 0;
    const xsDefaultMax = 20;

    const topAxis = {
      type: 'linear',
      position: 'top',
      stack: 'trends',
      stackWeight: 1,
      // Their labels are drawn by trendsPlugin; this keeps their room.
      afterFit: (scale: Scale) => { scale.height = this.topAxisHeight(); },
      border: { display: false },
      ticks: { display: false },
      grid: { display: false }
    } as const;
    this.lineChartOptions.scales = {
      y: {
        type: "linear",
        display: true,
        position: "left",
        reverse: true, // 0 (now) at top; older increases downward
        border: { display: false },
        // Now, the middle and the start of the window.
        afterBuildTicks: (scale: Scale) => {
          scale.ticks = [scale.min, (scale.min + scale.max) / 2, scale.max].map(value => ({ value }));
        },
        ticks: {
          autoSkip: false,
          align: 'inner',
          color: this.theme().contrastDim,
          font: () => ({ family: this.fontFamily, size: this.yTickFontPx() }),
          callback: (value: string | number) => {
            const ms = Number(value);
            return this.getWindowMs(datasetConfig.timeScaleFormat) >= 5 * 60_000
              ? `${+(ms / 60_000).toFixed(1)}'`
              : `${Math.round(ms / 1000)}"`;
          }
        },
        grid: {
          display: true,
          drawTicks: false,
          color: this.theme().contrastDimmer
        }
      },
      // Side by side: the speed on the left, a gap, the direction on the right. min and max follow the data, in
      // updateChartAfterDataChange.
      x: { ...topAxis, min: xDefaultMin, max: xDefaultMax },
      xGap: { ...topAxis, stackWeight: 0.06, min: 0, max: 1 },
      xSpeed: { ...topAxis, min: xsDefaultMin, max: xsDefaultMax }
    };

    // TWS / TWD labels and values are in the HTML header.
    this.lineChartOptions.plugins = {
      legend: { display: false }
    };
  }

  private createDatasets() {
    this.lineChartData.datasets = [];
    this.lineChartData.datasets.push(
      {
        label: 'Value',
        data: [],
        order: 2,
        parsing: false,
        normalized: true,
        tension: 0,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        hidden: true,
        fill: false,
        xAxisID: 'x'
      },
      {
        label: 'SMA',
        data: [],
        order: 0,
        parsing: false,
        normalized: true,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        borderJoinStyle: 'round',
        borderWidth: () => this.fontPx(4),
        backgroundColor: context => this.directionFill(context),
        xAxisID: 'x'
      },
      {
        label: 'lastAverage',
        data: [],
        order: 1,
        parsing: false,
        normalized: true,
        tension: 0,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        borderWidth: 0,
        borderColor: '',
        fill: false,
        hidden: true,
        xAxisID: 'x'
      },
      {
        label: 'lastMinimum',
        data: [],
        order: 3,
        parsing: false,
        normalized: true,
        hidden: true,
        xAxisID: 'x'
      },
      {
        label: 'lastMaximum',
        data: [],
        order: 4,
        parsing: false,
        normalized: true,
        hidden: true,
        xAxisID: 'x'
      },
      // Speed datasets (5..9)
      {
        label: 'Value Speed',
        data: [],
        order: 2,
        parsing: false,
        normalized: true,
        tension: 0,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        hidden: true,
        fill: false,
        xAxisID: 'xSpeed'
      },
      {
        label: 'SMA Speed',
        data: [],
        order: 0,
        parsing: false,
        normalized: true,
        tension: 0.2,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        borderJoinStyle: 'round',
        borderWidth: () => this.fontPx(4),
        // To the left edge of its half: a value far below the scale, cut at the edge.
        fill: { value: Number.MIN_SAFE_INTEGER },
        backgroundColor: context => this.speedFill(context),
        xAxisID: 'xSpeed'
      },
      {
        label: 'lastAverage Speed',
        data: [],
        order: 1,
        parsing: false,
        normalized: true,
        tension: 0,
        pointRadius: 0,
        pointHoverRadius: 0,
        pointHitRadius: 0,
        borderWidth: 0,
        borderColor: '',
        fill: false,
        hidden: true,
        xAxisID: 'xSpeed'
      },
      {
        label: 'lastMinimum Speed',
        data: [],
        order: 3,
        parsing: false,
        normalized: true,
        hidden: true,
        xAxisID: 'xSpeed'
      },
      {
        label: 'lastMaximum Speed',
        data: [],
        order: 4,
        parsing: false,
        normalized: true,
        hidden: true,
        xAxisID: 'xSpeed'
      }
    );

    this.setDatasetsColors();
  }

  private startStreaming(): void {
    this._dsDirectionSub?.unsubscribe();
    this._dsSpeedSub?.unsubscribe();
    if (!this.chart || !this.dataSourceInfo) {
      return;
    }

    // Through the data directive: the datasets' staleness reaches the widget's stale indicator.
    this._dsDirectionSub = this.streams.observeDataset(`${this.id()}-twd`, points => this.onSeriesPoints(points, 0, 'deg', true));
    this._dsSpeedSub = this.streams.observeDataset(`${this.id()}-tws`, points => this.onSeriesPoints(points, 5, 'knots', false));
    if (!this._dsDirectionSub || !this._dsSpeedSub) {
      this._dsDirectionSub?.unsubscribe();
      this._dsSpeedSub?.unsubscribe();
      this._dsDirectionSub = this._dsSpeedSub = null;
    }
  }

  /**
   * Feeds one stream's points (direction or speed) into its five datasets from `baseIndex`: the first
   * batch whole, then live points, dropping the oldest once past the source's point count.
   */
  private onSeriesPoints(dsPointOrBatch: IDatasetServiceDatapoint | IDatasetServiceDatapoint[], baseIndex: 0 | 5,
    toUnit: 'deg' | 'knots', unwrap: boolean): void {
    const chart = this.chart;
    const dataSourceInfo = this.dataSourceInfo;
    if (!chart || !dataSourceInfo) return;
    if (Array.isArray(dsPointOrBatch)) {
      this.pushRowsGeneric(dsPointOrBatch, baseIndex, toUnit, unwrap);
    } else {
      this.pushRowsGeneric([dsPointOrBatch], baseIndex, toUnit, unwrap);
      const values = chart.data.datasets[baseIndex]?.data;
      if (Array.isArray(values) && values.length > dataSourceInfo.maxDataPoints) {
        for (let i = baseIndex; i <= baseIndex + 4; i++) {
          const ds = chart.data.datasets[i]?.data;
          if (Array.isArray(ds)) ds.shift();
        }
      }
    }
    this.scheduleChartUpdate();
  }

  /**
   * Unwraps directions into a continuous line: each value moves by whole turns to within 180° of
   * the previous one (358 then 1 becomes 358, 361), starting from `from` (the series' last drawn
   * point) so live points continue the line. The axis is continuous too; its labels show 0-360.
   */
  private unwrapAngles(degrees: (number | null)[], from: number | null = null): (number | null)[] {
    let prev = from;
    return degrees.map(val => {
      if (val == null) return null;
      const x = prev == null ? val : prev + angleTurn(prev, val);
      prev = x;
      return x;
    });
  }

  private getRowValue(row: IDatasetServiceDatapoint, datasetType: 'value' | 'sma' | 'avg' | 'min' | 'max'): number | null {
    switch (datasetType) {
      case 'value': return row.data.value ?? null;
      case 'sma': return row.data.sma ?? null;
      case 'avg': return row.data.lastAverage ?? null;
      case 'min': return row.data.lastMinimum ?? null;
      case 'max': return row.data.lastMaximum ?? null;
      default: return null;
    }
  }

  // Generic transform for degree/knots series
  private transformRows(rows: IDatasetServiceDatapoint[], datasetType: 'value' | 'sma' | 'avg' | 'min' | 'max', toUnit: 'deg' | 'knots', unwrap: boolean, unwrapFrom: number | null = null): IDataSetRow[] {
    const vals = rows.map(row => {
      const raw = this.getRowValue(row, datasetType);
      return raw == null ? null : this.unitsService.convertToUnit(toUnit, raw);
    });

    const xs = unwrap ? this.unwrapAngles(vals, unwrapFrom) : vals;

    return rows.map((row, idx) => ({
      x: xs[idx] as number,
      y: row.timestamp,
      ts: row.timestamp,
    }));
  }

  // Push a batch of rows into 5 consecutive datasets starting at baseIndex
  private pushRowsGeneric(rows: IDatasetServiceDatapoint[], baseIndex: 0 | 5, toUnit: 'deg' | 'knots', unwrap: boolean): void {
    const chart = this.chart;
    if (!chart) return;
    const types: ('value' | 'sma' | 'avg' | 'min' | 'max')[] = ['value', 'sma', 'avg', 'min', 'max'];
    const lastX = (data: IDataSetRow[] | undefined) => {
      const x = data?.length ? data[data.length - 1].x : null;
      return typeof x === 'number' && isFinite(x) ? x : null;
    };
    const AVG = 2;
    // The average goes first: an empty series starts on the same turn as the average, so the five
    // direction lines stay together across north; a series with points continues from its last one.
    [AVG, 0, 1, 3, 4].forEach(i => {
      const dataset = chart.data.datasets[baseIndex + i];
      if (!dataset || !Array.isArray(dataset.data)) return;
      const data = dataset.data as IDataSetRow[];
      const from = unwrap ? lastX(data) ?? (i === AVG ? null : lastX(chart.data.datasets[baseIndex + AVG]?.data as IDataSetRow[] | undefined)) : null;
      data.push(...this.transformRows(rows, types[i], toUnit, unwrap, from));
    });
  }

  // Minimal absolute angular distance in degrees [0, 180]
  private angularDiff(a: number, b: number): number {
    return Math.abs(angleTurn(b, a));
  }

  // More flexible: choose from provided mantissas (ascending) for a nice step
  private niceStepFromMantissas(step: number, mantissas: number[]): number {
    if (!isFinite(step) || step <= 0) return 1;
    const exp = Math.floor(Math.log10(step));
    const base = step / Math.pow(10, exp);
    const chosen = mantissas.find(m => base <= m) ?? mantissas[mantissas.length - 1];
    return chosen * Math.pow(10, exp);
  }

  /**
   * Coalesce the chart recompute + repaint into a single animation frame. The direction (-twd) and
   * speed (-tws) streams frequently emit in the same frame; without this, each emission runs the
   * full 10-dataset y recompute and a chart.update('none'), doing that work twice per frame.
   */
  private scheduleChartUpdate(): void {
    if (this._chartUpdateRafId != null) return;
    this._chartUpdateRafId = requestAnimationFrame(() => {
      this._chartUpdateRafId = null;
      if (!this.chart || !this.hasValidDatasets()) return;
      this.updateChartAfterDataChange();
      this.updateHeaderReadings();
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    });
  }

  /** Current speed and direction for the HTML header (see the template): the latest raw values. */
  private updateHeaderReadings(): void {
    const datasets = this.chart?.data?.datasets ?? this.lineChartData.datasets;
    const last = (index: number): number | undefined => {
      const data = datasets[index]?.data as IDataSetRow[] | undefined;
      const x = data?.length ? data[data.length - 1]?.x : undefined;
      return typeof x === 'number' && isFinite(x) ? x : undefined;
    };
    const speed = last(5); // first speed dataset (see dataset order)
    const dir = last(0); // first direction dataset
    this.speedText.set(speed !== undefined ? speed.toFixed(1) : '--');
    this.dirText.set(dir !== undefined ? normalizeAngle(dir).toFixed(0) : '--');
    // From the curve, not the latest reading: steadier, and always on the same side as the curve's newest point.
    const recent = last(1);
    const average = last(2);
    this.deviation.set(recent !== undefined && average !== undefined ? Math.round(angleTurn(average, recent)) || 0 : null);
  }

  /**
   * Verify that all datasets are properly initialized before chart update.
   * This prevents the annotation plugin from trying to access undefined datasets.
   */
  private hasValidDatasets(): boolean {
    const datasets = this.chart?.data?.datasets;
    if (!Array.isArray(datasets) || datasets.length < 10) return false;
    // Ensure all 10 datasets exist and have data array
    for (let i = 0; i < 10; i++) {
      const ds = datasets[i];
      if (!ds || !Array.isArray(ds.data)) return false;
    }
    return true;
  }

  private updateChartAfterDataChange() {
    const chart = this.chart;
    if (!chart) return;
    // Calculate dynamic x (direction) scale range based on lastAverage center and lastMin/Max distances (with wrap-around)
    const dirAvgArr = chart.data.datasets[2]?.data as IDataSetRow[] | undefined;
    const dirSmaArr = chart.data.datasets[1]?.data as IDataSetRow[] | undefined;
    const dirValArr = chart.data.datasets[0]?.data as IDataSetRow[] | undefined;
    const hasAvg = !!dirAvgArr?.length;
    const hasSma = !!dirSmaArr?.length;
    const hasVal = !!dirValArr?.length;
    // Center MUST be the latest lastAverage value when available, else fall back to SMA, else Value
    const centerVal = hasAvg
      ? dirAvgArr![dirAvgArr!.length - 1].x
      : hasSma
        ? dirSmaArr![dirSmaArr!.length - 1].x
        : hasVal
          ? dirValArr![dirValArr!.length - 1].x
          : undefined;
    if (typeof centerVal === 'number' && isFinite(centerVal)) {
      // Try to use lastMinimum/Maximum if available; else derive half-range from recent window using angular distance
      const minDs = chart.data.datasets[3]?.data as IDataSetRow[] | undefined;
      const maxDs = chart.data.datasets[4]?.data as IDataSetRow[] | undefined;
      const lastMin = minDs?.length ? minDs[minDs.length - 1].x : undefined;
      const lastMax = maxDs?.length ? maxDs[maxDs.length - 1].x : undefined;
      const minDiff = typeof lastMin === 'number' && isFinite(lastMin) ? this.angularDiff(centerVal, lastMin) : Number.NaN;
      const maxDiff = typeof lastMax === 'number' && isFinite(lastMax) ? this.angularDiff(centerVal, lastMax) : Number.NaN;
      let halfRange = Number.isFinite(minDiff) || Number.isFinite(maxDiff)
        ? Math.max(Number.isFinite(minDiff) ? minDiff : 0, Number.isFinite(maxDiff) ? maxDiff : 0)
        : Number.NaN;
      if (!Number.isFinite(halfRange)) {
        const src = hasAvg ? dirAvgArr! : hasSma ? dirSmaArr! : dirValArr!;
        const take = Math.min(30, src?.length ?? 0);
        if (take > 1) {
          const slice = src!.slice(src!.length - take);
          const xs = slice.map(p => p.x).filter(v => typeof v === 'number' && isFinite(v)) as number[];
          if (xs.length) {
            halfRange = xs.reduce((m, v) => Math.max(m, this.angularDiff(centerVal, v)), 0);
          }
        }
      }
      // Ensure a sensible minimum half-range so the axis doesn't collapse on first point
      const minHalfRangeDeg = 15; // shows a 30° window initially
      halfRange = Math.max(halfRange || 0, minHalfRangeDeg);
      // 5 ticks (4 intervals) with a nice step, snapped to grid around the chosen center
      const requestedStep = (2 * halfRange) / 4; // = halfRange / 2
      // Allow 15° by including 1.5 mantissa; also support 7.5
      const dStep = this.niceStepFromMantissas(requestedStep, [1, 1.5, 2, 2.5, 5, 7.5, 10]);
      // Place center exactly at lastAverage
      const xMin = centerVal - 2 * dStep;
      const xMax = centerVal + 2 * dStep;
      const xScale = chart.options.scales as unknown as { x?: { min?: number; max?: number } };
      if (xScale.x) {
        xScale.x.min = xMin;
        xScale.x.max = xMax;
      }
      this.directionCenter = centerVal;
      this.setDirectionFill();
    }

    // Calculate dynamic xSpeed (knots) scale range based on lastAverage center and lastMin/Max distances
    const sAvgArr = chart.data.datasets[7]?.data as IDataSetRow[] | undefined;
    if (sAvgArr && sAvgArr.length) {
      const sIdx = sAvgArr.length - 1;
      const sAvg = sAvgArr[sIdx]?.x ?? 0;
      const sMin = (chart.data.datasets[8].data as IDataSetRow[])[sIdx]?.x ?? sAvg;
      const sMax = (chart.data.datasets[9].data as IDataSetRow[])[sIdx]?.x ?? sAvg;
      const sDiffMin = Math.abs(sAvg - sMin);
      const sDiffMax = Math.abs(sMax - sAvg);
      let halfRangeS = Math.max(sDiffMin, sDiffMax);
      // Guard minimum half-range to avoid collapse
      const minHalfRangeS = 0.5; // knots
      halfRangeS = Math.max(halfRangeS, minHalfRangeS);
      // Target 5 ticks (4 intervals) with a nice step (ceiling)
      const requestedStep = (2 * halfRangeS) / 4; // = halfRangeS / 2
      // Preserve previous speed behavior (no 1.5/7.5 mantissas)
      const spStep = this.niceStepFromMantissas(requestedStep, [1, 2, 2.5, 5, 10]);
      // Keep center exactly at lastAverage Speed
      const spMin = sAvg - 2 * spStep;
      const spMax = sAvg + 2 * spStep;
      const scales = chart.options.scales as unknown as { xSpeed?: { min?: number; max?: number } };
      if (scales.xSpeed) {
        scales.xSpeed.min = spMin;
        scales.xSpeed.max = spMax;
      }
    }

    // Fixed, non-scrolling y-axis window (relative age)
    const windowMs = this.getWindowMs(this.datasetConfig?.timeScaleFormat);
    const data0 = chart.data.datasets[0].data as (IDataSetRow[]);
    if (data0.length > 0) {
      const nowTs = Date.now();
      // Recompute y for all datasets as age (ms) relative to now
      chart.data.datasets.forEach(ds => {
        (ds.data as IDataSetRow[]).forEach(p => {
          const ts = p.ts ?? p.y;
          p.y = Math.max(0, Math.min(windowMs, nowTs - ts));
        });
      });
      // Lock y scale to [0, window]
      const yScale = chart.options.scales as unknown as { y?: { min?: number; max?: number } };
      if (yScale.y) {
        yScale.y.min = 0;
        yScale.y.max = windowMs;
      }
    }
  }

  private getWindowMs(fmt: TimeScaleFormat | undefined): number {
    return timeScaleMs(fmt, 0) || 60_000;
  }

  /** From the average to the curve: the port colour on its left, the starboard colour on its right, stronger far from it. */
  private directionFill({ chart }: ScriptableContext<'line'>): CanvasGradient | string {
    const { port, starboard } = this.theme();
    const scale = chart.scales?.['x'];
    if (!scale || !(scale.right > scale.left)) return port;
    const gradient = chart.ctx.createLinearGradient(scale.left, 0, scale.right, 0);
    gradient.addColorStop(0, port);
    gradient.addColorStop(0.5, withAlpha(port, 0.35));
    gradient.addColorStop(0.5, withAlpha(starboard, 0.35));
    gradient.addColorStop(1, starboard);
    return gradient;
  }

  /** From the left edge of the speed's half to the curve, stronger to the right. */
  private speedFill({ chart }: ScriptableContext<'line'>): CanvasGradient | string {
    const color = this.speedColor();
    const scale = chart.scales?.['xSpeed'];
    if (!scale || !(scale.right > scale.left)) return withAlpha(color, 0.3);
    const gradient = chart.ctx.createLinearGradient(scale.left, 0, scale.right, 0);
    gradient.addColorStop(0, withAlpha(color, 0.03));
    gradient.addColorStop(1, withAlpha(color, 0.6));
    return gradient;
  }

  /** The direction's line and fill belong to the wave: the bars take their place. */
  private setDirectionFill(): void {
    const direction = this.lineChartData.datasets[1];
    if (!direction) return;
    const wave = this.config().directionStyle === 'wave';
    direction.hidden = !wave;
    direction.fill = wave && this.directionCenter !== null ? { value: this.directionCenter } : false;
  }

  private setDatasetsColors(): void {
    const colors: Record<string, string> = { SMA: this.theme().contrast, 'SMA Speed': this.speedColor() };
    this.lineChartData.datasets.forEach(dataset => {
      const color = colors[dataset.label ?? ''];
      if (!color) return;
      dataset.borderColor = color;
      // Points are hidden: without a colour of their own, Chart.js would build the fill for each of them.
      dataset.pointBackgroundColor = color;
    });
    this.setDirectionFill();
  }

  private drawAverageLine({ ctx, chartArea }: Chart, px: number, color: string, dash: number[]): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = dash.length ? 'round' : 'butt';
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(px, chartArea.top);
    ctx.lineTo(px, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  }

  /** One bar per slice of the window, from the average to the mean of the slice's readings, older ones fainter. */
  private drawDirectionBars({ ctx, chartArea, scales, data }: Chart): void {
    const scale = scales['x'];
    if (!scale) return;
    const { port, starboard, contrast } = this.theme();
    // Numbers that share the 120 readings of the window equally.
    const slices = [20, 15, 12, 10, 8].find(count => chartArea.height / count >= 14) ?? 6;
    const step = chartArea.height / slices;
    const gap = Math.min(4, step * 0.2);
    const tip = this.fontPx(5);
    const center = scale.getPixelForValue((scale.min + scale.max) / 2);
    const readings = (data.datasets[0]?.data ?? []) as IDataSetRow[];
    ctx.save();
    for (const { slice, mean } of directionBars(readings, Date.now(), this.getWindowMs(this.datasetConfig?.timeScaleFormat), slices)) {
      const end = Math.min(scale.right, Math.max(scale.left, scale.getPixelForValue(mean)));
      const top = chartArea.top + slice * step + gap / 2;
      ctx.globalAlpha = 1 - 0.5 * slice / slices;
      ctx.fillStyle = end < center ? port : starboard;
      ctx.fillRect(Math.min(center, end), top, Math.abs(end - center), step - gap);
      ctx.globalAlpha = 1;
      ctx.fillStyle = contrast;
      ctx.fillRect(end < center ? end : end - tip, top, tip, step - gap);
    }
    ctx.restore();
  }

  /** The dot on the newest point of a line. */
  private drawNewestDot(chart: Chart, index: number): void {
    const point = chart.getDatasetMeta(index)?.data.at(-1);
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = this.theme().contrast;
    ctx.beginPath();
    ctx.arc(point.x, point.y, this.fontPx(7), 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }

  private drawAcquisition({ ctx, chartArea: area }: Chart): void {
    const width = Math.min(area.width * 0.7, 420);
    const height = 90;
    const x = area.left + (area.width - width) / 2;
    const y = area.top + (area.height - height) / 2;
    const { cardColor, contrastDim } = this.theme();
    ctx.save();
    // The lines stay visible behind it.
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = cardColor;
    ctx.fillRect(x, y, width, height);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = contrastDim;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = contrastDim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${this.fontPx(18)}px ${this.fontFamily}`;
    ctx.fillText('Data acquisition...', x + width / 2, y + height / 2);
    ctx.restore();
  }

  /** Height kept for the top axis labels: one line, plus a gap for the dots on the newest points. */
  private topAxisHeight(): number {
    return Math.round(this.axisFontPx() * 1.2) + this.fontPx(7) + 2;
  }

  /** A label above the chart. An average, in the centre, is bold. */
  private drawAxisLabel({ ctx, scales }: Chart, px: number, align: CanvasTextAlign, text: string): void {
    const average = align === 'center';
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = align;
    ctx.font = `${average ? 'bold' : 'normal'} ${this.axisFontPx()}px ${this.fontFamily}`;
    ctx.fillStyle = average ? this.theme().contrast : this.theme().contrastDim;
    ctx.fillText(text, px, scales['x'].top + this.axisFontPx());
    ctx.restore();
  }

  ngOnDestroy(): void {
    this._dsDirectionSub?.unsubscribe();
    this._dsSpeedSub?.unsubscribe();
    if (this._chartUpdateRafId != null) {
      cancelAnimationFrame(this._chartUpdateRafId);
      this._chartUpdateRafId = null;
    }
    // we need to destroy when moving Pages to remove Chart Objects
    this.chart?.destroy();
  }
}

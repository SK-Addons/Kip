import { Component, OnDestroy, ElementRef, viewChild, inject, effect, NgZone, input, untracked, Signal, signal, computed } from '@angular/core';
import { BreakpointObserver, Breakpoints, BreakpointState } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DatasetStreamService, IDatasetServiceDatapoint, IDatasetServiceDataSourceInfo } from '../../core/services/dataset-stream.service';
import { Subscription } from 'rxjs';
import { CanvasService } from '../../core/services/canvas.service';
import { UnitsService } from '../../core/services/units.service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { ITheme } from '../../core/services/app-service';
import { IDatasetServiceDatasetConfig, TimeScaleFormat } from '../../core/services/dataset-stream.service';
import { WidgetDatasetOrchestratorService, windTrendsPaths } from '../../core/services/widget-dataset-orchestrator.service';

import { Chart, ChartConfiguration, ChartData, ChartArea, Scale } from 'chart.js';
import 'chartjs-adapter-date-fns';
import { dimColor, getColors } from '../../core/utils/themeColors.utils';
import { textWidthEm } from '../../core/utils/widget-text.util';

interface IChartColors {
  valueLine: string,
  valueFill: string,
  averageLine: string,
  averageFill: string,
  averageChartLine: string,
  chartLabel: string,
  chartValue: string
}
interface IDataSetRow {
  x: number,
  y: number,     // age in ms (computed each update), or temporary ts at insert
  ts?: number    // original timestamp in ms, used to recompute age
}

@Component({
  selector: 'widget-windtrends-chart',
  templateUrl: './widget-windtrends-chart.component.html',
  styleUrl: './widget-windtrends-chart.component.scss',
})
export class WidgetWindTrendsChartComponent implements OnDestroy {
  // Host2 functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  // Runtime directive (merged config) provided by Host2
  private readonly runtime = inject(WidgetRuntimeDirective, { optional: true });
  // Static default config consumed by Host2 runtime merge
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    filterSelfPaths: true,
    color: 'contrast',
    timeScale: 'Last 30 Minutes',
    windTrendsSource: 'true'
  };
  private readonly ngZone = inject(NgZone);
  private readonly _dataset = inject(DatasetStreamService);
  private readonly datasetLifecycle = inject(WidgetDatasetOrchestratorService);
  private readonly canvasService = inject(CanvasService);
  private readonly unitsService = inject(UnitsService);
  private readonly responsive = inject(BreakpointObserver);
  protected isPhonePortrait: Signal<BreakpointState | undefined>;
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
  /** Pending coalesced chart recompute+repaint frame id (one per animation frame across both streams). */
  private _chartUpdateRafId: number | null = null;
  private datasetConfig: IDatasetServiceDatasetConfig | null = null;
  private dataSourceInfo: IDatasetServiceDataSourceInfo | null = null;
  private xCenter: number | null = null;
  private xStep: number | null = null;
  private xCenterSpeed: number | null = null;
  private xStepSpeed: number | null = null;
  // Visual constants
  private readonly CENTER_LINE_WIDTH = 4;
  private readonly GRID_LINE_WIDTH = 1;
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

  /**
   * Top axes: exactly five ticks from min to max (the centre in the middle). Chart.js would put
   * them on multiples of the step, so with a centre that isn't a multiple some labels moved or
   * went missing as the wind changed.
   */
  private fiveTicks(scale: Scale): void {
    const { min, max } = scale;
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return;
    scale.ticks = [0, 1, 2, 3, 4].map(i => ({ value: min + (max - min) * i / 4 }));
  }

  /**
   * Time axis: when the six labels would have to shrink below 80% of their size to fit the chart
   * height, only the first and last are shown (the grid lines stay).
   */
  private ySparse(): boolean {
    const height = this.chart?.chartArea?.height ?? 500;
    return height / 5 * 0.6 < this.fontPx(15) * 0.8;
  }

  /** Time axis labels: as for fontPx, and small enough that the labels shown fit the chart height. */
  private yTickFontPx(): number {
    const height = this.chart?.chartArea?.height ?? 500;
    const room = this.ySparse() ? height * 0.3 : height / 5 * 0.6;
    return Math.max(1, Math.min(this.fontPx(15), Math.round(room)));
  }

  /** Time axis title (drawn vertically): as for fontPx, and no longer than the chart height. */
  private yTitleFontPx(text: string): number {
    const height = this.chart?.chartArea?.height ?? 500;
    return Math.max(1, Math.min(this.fontPx(14), Math.floor(height * 0.95 / Math.max(1, textWidthEm(text)))));
  }

  /**
   * Font size for the top axis labels: as for fontPx, and small enough that the five labels of
   * each half never overlap (the edge labels sit 5 px in from the edge, the others are centred),
   * with a gap of about 0.4 label width between them.
   */
  private axisFontPx(full: number): number {
    const fit = this.axisLabelFit(this.xSparse() ? 2 : 4);
    return Math.max(1, Math.min(this.fontPx(full), Math.round(fit * full / 18)));
  }

  /** Largest label size (for a full size of 18) that fits labels `intervals` per half of the chart. */
  private axisLabelFit(intervals: number): number {
    const spacing = ((this.chart?.chartArea?.width ?? 500) / 2) / intervals;
    return (spacing - 5) / (1.9 * textWidthEm('888°', 'bold'));
  }

  /**
   * Top axes: when the five labels of each half would have to shrink below 80% of their size,
   * only the edges and the centre are labelled (the grid lines stay), so the labels keep a
   * readable size in small tiles.
   */
  private xSparse(): boolean {
    return this.axisLabelFit(4) < this.fontPx(18) * 0.8;
  }

  // Header: current true wind speed and direction (HTML, so it scales with the tile).
  protected readonly speedText = signal('--');
  protected readonly dirText = signal('--');
  /** Apparent mode: 'P' / 'S' after the angle, coloured by side. */
  protected readonly dirSide = signal<'' | 'P' | 'S'>('');
  protected readonly isApparent = computed(() => this.runtime?.options()?.windTrendsSource === 'apparent');
  protected readonly speedLabel = computed(() => this.isApparent() ? 'AWS' : 'TWS');
  protected readonly dirLabel = computed(() => this.isApparent() ? 'AWA' : 'TWD');
  /** Speed unit symbol (the datasets are in knots). */
  protected readonly speedUnit = computed(() => this.unitsService.getSymbol('knots'));

  /** Angle as shown: a compass bearing (true wind) or degrees off the bow with P / S (apparent). */
  private formatDir(degrees: number): string {
    if (!this.isApparent()) return `${this.normalizeAngle(degrees).toFixed(0)}°`;
    const off = ((degrees % 360) + 540) % 360 - 180;
    const side = off < -0.5 ? 'P' : off > 0.5 ? 'S' : '';
    return `${Math.abs(off).toFixed(0)}°${side}`;
  }
  protected readonly labelColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.runtime?.options()?.color ?? 'contrast', theme).dim : 'var(--kip-contrast-dim-color)';
  });
  protected readonly valueColor = computed(() => this.getThemeColors().chartValue);
  /** Unit and degree sign: one tone lower than the value. */
  protected readonly unitColor = computed(() => dimColor(this.valueColor(), this.theme()));
  private readonly isPortrait = (): boolean => this.isPhonePortrait()?.matches === true;

  // Paint background under grid lines (chartArea only) so it appears beneath grids
  private gridBackgroundPlugin = {
    id: 'xSpeedGridBackground',
    beforeDraw: (chart: Chart) => {
      const area = chart.chartArea as ChartArea | undefined;
      if (!area) return;
      const ctx = chart.ctx as CanvasRenderingContext2D;
      const theme = this.theme();
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = theme.background;
      // Fill exactly the plotting area where grid lines are drawn
      ctx.fillRect(area.left, area.top, area.width / 2, area.height);
      ctx.restore();
    }
  };
  private centerTickPlugin = {
    id: 'centerTickStyle',
    afterDraw: (chart: Chart) => {
      const ctx = chart.ctx as CanvasRenderingContext2D;
      const area = chart.chartArea as ChartArea;
      const theme = this.theme();
      const scaleMap = chart.scales as Record<string, Scale | undefined>;
      const optScales = chart.options?.scales as Record<string, { min?: number; max?: number }> | undefined;

      // Loading overlay flag; do not skip drawings so all lines are visible on load
      const dirVals = chart.data?.datasets?.[0]?.data as (IDataSetRow[] | undefined);
      const spdVals = chart.data?.datasets?.[5]?.data as (IDataSetRow[] | undefined);
      const ready = (dirVals?.length ?? 0) >= 2 && (spdVals?.length ?? 0) >= 2;

      const drawForAxis = (axisKey: 'x' | 'xSpeed', format: (v: number) => string) => {
        const scale = scaleMap?.[axisKey] as (Scale | undefined);
        const scales = optScales;
        if (!scale) return;
        // Use configured min/max if present, else fall back to built scale bounds
        const sAny = scale as unknown as { min?: number; max?: number };
        const min = (scales?.[axisKey]?.min as number | undefined) ?? sAny.min;
        const max = (scales?.[axisKey]?.max as number | undefined) ?? sAny.max;
        if (typeof min !== 'number' || typeof max !== 'number' || !isFinite(min) || !isFinite(max)) return;
        const center = (min + max) / 2;
        const px = scale.getPixelForValue(center);
        ctx.save();
        // Center guideline for the given axis
        ctx.strokeStyle = theme.contrastDim;
        ctx.lineWidth = this.CENTER_LINE_WIDTH;
        ctx.beginPath();
        ctx.moveTo(px, area.top);
        ctx.lineTo(px, area.bottom);
        ctx.stroke();
        ctx.restore();
        this.drawTopAxisLabels(chart, scale, min, max, format, axisKey === 'xSpeed' ? 'left' : 'right');
      };

      drawForAxis('x', (v) => this.formatDir(v));
      drawForAxis('xSpeed', (v) => {
        const step = this.xStepSpeed ?? 1;
        return v.toFixed(Math.max(0, Math.min(3, Math.ceil(-Math.log10(step)))));
      });

      // Draw xSpeed rightmost tick label shifted slightly left (custom label)
      const xSpeedScale = (scaleMap?.['xSpeed'] as (Scale | undefined));
      if (xSpeedScale) {
        const scales = optScales;
        const sAny = xSpeedScale as unknown as { min?: number; max?: number };
        const xmax = (scales?.['xSpeed']?.max as number | undefined) ?? sAny.max;
        if (typeof xmax === 'number' && isFinite(xmax)) {
          const px = xSpeedScale.getPixelForValue(xmax);

          // Extend the rightmost xSpeed tick vertical line 10px above the top time scale line
          ctx.save();
          ctx.strokeStyle = theme.contrastDim;
          ctx.lineWidth = this.GRID_LINE_WIDTH;
          ctx.beginPath();
          const xLine = Math.round(px) + 0.5;
          ctx.moveTo(xLine, area.bottom);
          ctx.lineTo(xLine, area.top - this.topAxisHeight());
          ctx.stroke();
          ctx.restore();
        }
      }

      // Current speed and direction go to the HTML header (see the template).
      const ds = chart.data?.datasets as unknown as { label?: string; data: IDataSetRow[] }[];
      const speedVal = ds?.[5]?.data; // first speed dataset index (see dataset order)
      const lastSpeed = speedVal?.length ? speedVal[speedVal.length - 1]?.x : undefined;
      this.speedText.set(typeof lastSpeed === 'number' && isFinite(lastSpeed) ? lastSpeed.toFixed(1) : '--');
      const dirVal = ds?.[0]?.data; // first direction dataset index
      const lastDir = dirVal?.length ? dirVal[dirVal.length - 1]?.x : undefined;
      if (typeof lastDir === 'number' && isFinite(lastDir)) {
        const off = ((lastDir % 360) + 540) % 360 - 180;
        this.dirText.set(this.isApparent() ? Math.abs(off).toFixed(0) : this.normalizeAngle(lastDir).toFixed(0));
        this.dirSide.set(this.isApparent() ? (off < -0.5 ? 'P' : off > 0.5 ? 'S' : '') : '');
      } else {
        this.dirText.set('--');
        this.dirSide.set('');
      }

      // Draw loading overlay box/text visible above background; keep lines visible via semi-transparent fill
      if (!ready) {
        const boxW = Math.min(area.width * 0.7, 420);
        const boxH = 90;
        const x = area.left + (area.width - boxW) / 2;
        const y = area.top + (area.height - boxH) / 2;
        // Background with slight transparency so lines remain visible
        ctx.save();
        ctx.globalAlpha = 0.82;
        ctx.fillStyle = theme.background;
        ctx.fillRect(x, y, boxW, boxH);
        ctx.restore();
        // Border on top
        ctx.save();
        ctx.strokeStyle = theme.contrastDim;
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, boxW, boxH);
        ctx.restore();
        // Text over everything
        ctx.save();
        ctx.fillStyle = this.getThemeColors().chartLabel;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${this.fontPx(18)}px ${this.fontFamily}`;
        ctx.fillText('Data acquisition...', x + boxW / 2, y + boxH / 2);
        ctx.restore();
      }
    }
  };

  constructor() {
    this.isPhonePortrait = toSignal(this.responsive.observe(Breakpoints.HandsetPortrait), { initialValue: undefined });
    // Theme or config color changes -> restyle chart
    effect(() => {
      const theme = this.theme();
      const cfg = this.runtime?.options();
      if (!theme || !cfg) return;
      untracked(() => {
        if (this.datasetConfig && this.chart) {
          this.setChartOptions();
          this.setDatasetsColors();
          this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
        }
      });
    });

    // Config lifecycle (timeScale or color): recreate datasets when timeScale changes
    effect(() => {
      const cfg = this.runtime?.options();
      if (!cfg) return;
      const expectedPath = windTrendsPaths(cfg.windTrendsSource === 'apparent' ? 'apparent' : 'true').direction;
      const needsDataset = !this.datasetConfig || this.datasetConfig.timeScaleFormat !== cfg.timeScale
        || this.datasetConfig.path !== expectedPath;
      if (needsDataset) {
        this.syncServiceDatasets();
        this.startWidget();
      } else if (this.chart) {
        // color-only change already handled above, but ensure labels updated
        this.setChartOptions();
      }
    });
  }

  private startWidget(): void {
    // Guard until canvas view is ready
    if (!this.widgetDataChart()) return;
    this.datasetConfig = this._dataset.getDatasetConfig(`${this.id()}-twd`) ?? null;
    this.dataSourceInfo = this._dataset.getDataSourceInfo(`${this.id()}-twd`) ?? null;
    if (!this.datasetConfig) return;
    this.createDatasets();
    this.setChartOptions();
    if (!this.chart) {
      const ctx = this.widgetDataChart()?.nativeElement.getContext('2d');
      if (!ctx) return;
      this.chart = new Chart<'line', IDataSetRow[]>(ctx, {
        type: this.lineChartType,
        data: this.lineChartData,
        options: this.lineChartOptions,
        plugins: [this.gridBackgroundPlugin, this.centerTickPlugin]
      });
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    } else {
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    }
    this.startStreaming();
  }

  private syncServiceDatasets(): void {
    const cfg = this.runtime?.options();
    if (!cfg || cfg.timeScale === '') return;
    this.datasetLifecycle.syncWindTrendsDatasets(this.id(), cfg.timeScale as TimeScaleFormat, cfg.windTrendsSource === 'apparent' ? 'apparent' : 'true');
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
    const xDefaultStep = (xDefaultMax - xDefaultMin) / 4; // 5 ticks
    // Provide initial xSpeed (knots) range as well
    const xsDefaultMin = 0;
    const xsDefaultMax = 20;
    const xsDefaultStep = (xsDefaultMax - xsDefaultMin) / 4; // 5 ticks

    this.lineChartOptions.scales = {
      y: {
        type: "linear",
        display: true,
        position: "right",
        reverse: true, // 0 (now) at top; older increases downward
        title: {
          display: true,
          text: `${datasetConfig.timeScaleFormat}`,
          align: "center",
          // Flush with the tile padding on the right, a small gap to the time labels.
          padding: { top: 2, bottom: 0 },
          font: () => ({ family: this.fontFamily, size: this.yTitleFontPx(`${datasetConfig.timeScaleFormat}`) })
        },
        ticks: {
          count: 6,            // 6 lines including start/end
          autoSkip: false,
          includeBounds: true,
          align: 'inner',
          major: { enabled: true },
          font: () => ({ family: this.fontFamily, size: this.yTickFontPx() }),
          callback: (value: string | number, index: number, ticks: unknown[]) => {
            if (this.ySparse() && index !== 0 && index !== ticks.length - 1) return '';
            const ms = Number(value);
            const fmt = datasetConfig.timeScaleFormat;
            const windowMs = this.getWindowMs(fmt);
            // 5-minute scale: show whole minutes
            if (fmt === 'Last 5 Minutes') {
              const m = Math.round(ms / 60_000);
              return `${m}'`;
            }
            // >= 10 minutes → minutes; else seconds
            if (windowMs >= 10 * 60_000) {
              const m = Math.round(ms / 60_000);
              return `${m}'`;
            }
            const s = Math.round(ms / 1000);
            return `${s}"`;
          }
        },
        grid: {
          display: true,
          color: this.theme().contrastDimmer
        }
      },
      x: {
        type: "linear",
        position: "top",
        stack: 'trends',
        beginAtZero: false,
        bounds: 'ticks',
        min: xDefaultMin,
        max: xDefaultMax,
        // min/max will be set dynamically in updateChartAfterDataChange
        title: { display: false },
        afterBuildTicks: (scale: Scale) => this.fiveTicks(scale),
        // Labels are drawn by the centerTickStyle plugin, all on one line; this keeps their room.
        afterFit: (scale: Scale) => { scale.height = this.topAxisHeight(); },
        ticks: {
          display: false,
          count: 5,
          align: 'inner',
          autoSkip: false,
          includeBounds: true,
          stepSize: xDefaultStep,
          minRotation: 0,
          maxRotation: 0,
          callback: (value: string | number, index: number) => {
            if (this.xSparse() && (index === 1 || index === 3)) return '';
            const numericValue = Number(value);
            // Hide the default center tick label; plugin will draw a bold themed label there
            const center = this.xCenter ?? Number.NaN;
            if (this.nearlyEqual(numericValue, center)) return '';
            // Hide leftmost label (at min) to avoid overlap with custom shifted label
            const scales = this.chart?.options?.scales as unknown as { x?: { min?: number } } | undefined;
            const minOpt = scales?.x?.min;
            if (typeof minOpt === 'number' && this.nearlyEqual(numericValue, minOpt)) return '';
            return this.formatDir(numericValue);
          },
          // Make the center tick bold and themed using precomputed midpoint/step
          font: (ctx) => {
            const tickVal = (ctx as unknown as { tick?: { value: number } }).tick?.value ?? Number.NaN;
            const center = this.xCenter ?? Number.NaN;
            const isCenter = this.nearlyEqual(tickVal, center);
            return { family: this.fontFamily, size: this.axisFontPx(18), weight: isCenter ? 'bold' : 'normal' };
          },
          color: (ctx) => {
            const tickVal = (ctx as unknown as { tick?: { value: number } }).tick?.value ?? Number.NaN;
            const center = this.xCenter ?? Number.NaN;
            const isCenter = this.nearlyEqual(tickVal, center);
            return isCenter ? this.theme().contrast : undefined;
          },
        },
        grid: {
          display: true,
          color: (ctx) => {
            const tickVal = (ctx as unknown as { tick?: { value: number }, scale: Scale }).tick?.value ?? Number.NaN;
            const scale = (ctx as unknown as { scale: Scale }).scale;
            const scales = this.chart?.options?.scales as unknown as { x?: { min?: number } } | undefined;
            const sAny = scale as unknown as { min?: number };
            const min = (scales?.x?.min as number | undefined) ?? sAny.min;
            const isMin = this.nearlyEqual(tickVal, min as number);
            return isMin ? 'rgba(0,0,0,0)' : this.theme().contrastDimmer;
          },
          lineWidth: 1
        }
      },
      xSpeed: {
        type: "linear",
        position: "top",
        stack: 'trends',
        beginAtZero: false,
        bounds: 'ticks',
        min: xsDefaultMin,
        max: xsDefaultMax,
        title: { display: false },
        afterBuildTicks: (scale: Scale) => this.fiveTicks(scale),
        // Labels are drawn by the centerTickStyle plugin, all on one line; this keeps their room.
        afterFit: (scale: Scale) => { scale.height = this.topAxisHeight(); },
        ticks: {
          display: false,
          count: 5,
          align: 'inner',
          autoSkip: false,
          includeBounds: true,
          stepSize: xsDefaultStep,
          minRotation: 0,
          maxRotation: 0,
          callback: (value: string | number, index: number) => {
            if (this.xSparse() && (index === 1 || index === 3)) return '';
            const center = this.xCenterSpeed ?? Number.NaN;
            if (this.nearlyEqual(value as number, center)) return '';
            // Hide rightmost label (at max) to avoid overlap with custom shifted label
            const scales = this.chart?.options?.scales as unknown as { xSpeed?: { max?: number } } | undefined;
            const maxOpt = scales?.xSpeed?.max;
            if (typeof maxOpt === 'number' && this.nearlyEqual(value as number, maxOpt)) return '';
            // Derive decimals from step so adjacent ticks remain distinct
            const stepS = this.xStepSpeed ?? Number.NaN;
            const s = Number.isFinite(stepS) ? stepS : 1;
            const dp = Math.max(0, Math.min(3, Math.ceil(-Math.log10(s))));
            return `${(value as number).toFixed(dp)}`;
          },
          font: (ctx) => {
            const tickVal = (ctx as unknown as { tick?: { value: number } }).tick?.value ?? Number.NaN;
            const center = this.xCenterSpeed ?? Number.NaN;
            const isCenter = this.nearlyEqual(tickVal, center);
            return { family: this.fontFamily, size: this.axisFontPx(18), weight: isCenter ? 'bold' : 'normal' };
          },
          color: (ctx) => {
            const tickVal = (ctx as unknown as { tick?: { value: number } }).tick?.value ?? Number.NaN;
            const center = this.xCenterSpeed ?? Number.NaN;
            const isCenter = this.nearlyEqual(tickVal, center);
            return isCenter ? this.theme().contrast : undefined;
          },
        },
        grid: {
          display: true,
          color: (ctx) => {
            const tickVal = (ctx as unknown as { tick?: { value: number }, scale: Scale }).tick?.value ?? Number.NaN;
            const scale = (ctx as unknown as { scale: Scale }).scale;
            const scales = this.chart?.options?.scales as unknown as { xSpeed?: { max?: number } } | undefined;
            const sAny = scale as unknown as { max?: number };
            const max = (scales?.xSpeed?.max as number | undefined) ?? sAny.max;
            const isMax = this.nearlyEqual(tickVal, max as number);
            return isMax ? 'rgba(0,0,0,0)' : this.theme().contrastDimmer;
          },
          lineWidth: 1
        }
      }
    };

    this.lineChartOptions.plugins = {
      // TWS / TWD labels and values are in the HTML header.
      title: {
        display: false,
        align: "end",
        text: `TWD `,
        color: this.getThemeColors().chartLabel,
        padding: this.isPortrait() ? { top: 3, bottom: 0 } : { top: 3, bottom: 0 },
        font: this.isPortrait() ? { size: 16, weight: 'normal' } : { size: 35, weight: 'normal' }
      },
      subtitle: {
        display: false,
        align: "start",
         text: ` TWS`,
        color: this.getThemeColors().chartLabel,
        padding: this.isPortrait() ? { top: -18, bottom: 12 } : { top: -41, bottom: 12 },
        font: this.isPortrait() ? { size: 16 } : { size: 35 }
      },
      legend: { display: false
      },
      annotation: {
        annotations: {}
      },
      streaming: {
        duration: dataSourceInfo.maxDataPoints * dataSourceInfo.sampleTime,
        delay: dataSourceInfo.sampleTime,
        frameRate: datasetConfig.timeScaleFormat === "day" ? 5 : datasetConfig.timeScaleFormat === "hour" ? 8 : datasetConfig.timeScaleFormat === "minute" ? 15 : 30,
      }
    }

    // Cache initial centers/steps for tick styling before first data update
    this.xCenter = (xDefaultMin + xDefaultMax) / 2;
    this.xStep = xDefaultStep;
    this.xCenterSpeed = (xsDefaultMin + xsDefaultMax) / 2;
    this.xStepSpeed = xsDefaultStep;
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
        borderWidth: 1,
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
        borderWidth: 10,
        fill: false,
        borderColor: (context) => {
          const chart = context.chart as Chart;
          const { ctx } = chart;
          return this.lineGradientForAxis(ctx, chart, 'x') ?? this.getThemeColors().averageLine;
        },
        backgroundColor: 'red',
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
        borderWidth: 1,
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
        borderWidth: 3,
        fill: false,
        borderColor: (context) => {
          const chart = context.chart as Chart;
          const { ctx } = chart;
          return this.lineGradientForAxis(ctx, chart, 'xSpeed') ?? this.getThemeColors().averageLine;
        },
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

    const batchThenLiveDir$ = this._dataset.getDatasetBatchThenLiveObservable(`${this.id()}-twd`);
    const batchThenLiveSpd$ = this._dataset.getDatasetBatchThenLiveObservable(`${this.id()}-tws`);

    if (!batchThenLiveDir$ || !batchThenLiveSpd$) {
      return;
    }

    this._dsDirectionSub = batchThenLiveDir$.subscribe(dsPointOrBatch => {
      const chart = this.chart;
      const dataSourceInfo = this.dataSourceInfo;
      if (!chart || !dataSourceInfo) return;
      if (Array.isArray(dsPointOrBatch)) {
        this.pushRowsToDatasets(dsPointOrBatch);
      } else {
        this.pushRowsToDatasets([dsPointOrBatch]);
        const dirDataset = chart.data.datasets[0]?.data;
        if (Array.isArray(dirDataset) && dirDataset.length > dataSourceInfo.maxDataPoints) {
          for (let i = 0; i <= 4; i++) {
            const ds = chart.data.datasets[i]?.data;
            if (Array.isArray(ds)) ds.shift();
          }
        }
      }
      this.scheduleChartUpdate();
    });

    this._dsSpeedSub = batchThenLiveSpd$.subscribe(dsPointOrBatch => {
      const chart = this.chart;
      const dataSourceInfo = this.dataSourceInfo;
      if (!chart || !dataSourceInfo) return;
      if (Array.isArray(dsPointOrBatch)) {
        this.pushRowsToSpeedDatasets(dsPointOrBatch);
      } else {
        this.pushRowsToSpeedDatasets([dsPointOrBatch]);
        const spdDataset = chart.data.datasets[5]?.data;
        if (Array.isArray(spdDataset) && spdDataset.length > dataSourceInfo.maxDataPoints) {
          for (let i = 5; i <= 9; i++) {
            const ds = chart.data.datasets[i]?.data;
            if (Array.isArray(ds)) ds.shift();
          }
        }
      }
      this.scheduleChartUpdate();
    });
  }

  private unwrapAngles(degrees: (number | null)[]): (number | null)[] {
    if (degrees.length === 0) return [];
    const unwrapped: (number | null)[] = [];
    let prev = null;
    for (const val of degrees) {
      if (val == null) {
        unwrapped.push(null);
        continue;
      }
      if (prev == null) {
        unwrapped.push(val);
        prev = val;
        continue;
      }
      let delta = val - prev;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      unwrapped.push(unwrapped[unwrapped.length - 1]! + delta);
      prev = val;
    }
    return unwrapped;
  }

  private pushRowsToDatasets(rows: IDatasetServiceDatapoint[]): void {
    this.pushRowsGeneric(rows, 0, 'deg', true);
  }

  private pushRowsToSpeedDatasets(rows: IDatasetServiceDatapoint[]): void {
    this.pushRowsGeneric(rows, 5, 'knots', false);
  }

  private getRowValue(row: IDatasetServiceDatapoint, datasetType: 'value' | 'sma' | 'ema' | 'dema' | 'avg' | 'min' | 'max'): number | null {
    switch (datasetType) {
      case 'value': return row.data.value ?? null;
      case 'sma': return row.data.sma ?? null;
      case 'ema': return row.data.ema ?? null;
      case 'dema': return row.data.doubleEma ?? null;
      case 'avg': return row.data.lastAverage ?? null;
      case 'min': return row.data.lastMinimum ?? null;
      case 'max': return row.data.lastMaximum ?? null;
      default: return null;
    }
  }

  // Generic transform for degree/knots series
  private transformRows(rows: IDatasetServiceDatapoint[], datasetType: 'value' | 'sma' | 'ema' | 'dema' | 'avg' | 'min' | 'max', toUnit: 'deg' | 'knots', unwrap: boolean): IDataSetRow[] {
    const vals = rows.map(row => {
      const raw = this.getRowValue(row, datasetType);
      return raw == null ? null : this.unitsService.convertToUnit(toUnit, raw);
    });

    const xs = unwrap ? this.unwrapAngles(vals) : vals;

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
    types.forEach((type, i) => {
      const dataset = chart.data.datasets[baseIndex + i];
      if (!dataset || !Array.isArray(dataset.data)) return;
      (dataset.data as IDataSetRow[])
        .push(...this.transformRows(rows, type, toUnit, unwrap));
    });
  }

  private normalizeAngle(angle: number): number {
    return ((angle % 360) + 360) % 360;
  }

  // Minimal absolute angular distance in degrees [0, 180]
  private angularDiff(a: number, b: number): number {
    const d = ((a - b + 540) % 360) - 180; // [-180, 180)
    return Math.abs(d);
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
      this.ngZone.runOutsideAngular(() => this.chart?.update('none'));
    });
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
      const xScale = chart.options.scales as unknown as { x?: { min?: number; max?: number; ticks?: { stepSize?: number } } };
      if (xScale.x) {
        xScale.x.min = xMin;
        xScale.x.max = xMax;
        xScale.x.ticks = { ...(xScale.x.ticks ?? {}), stepSize: dStep };
      }

      // Cache for tick styling
      this.xCenter = centerVal;
      this.xStep = dStep;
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
      const scales = chart.options.scales as unknown as { xSpeed?: { min?: number; max?: number; ticks?: { stepSize?: number } } };
      if (scales.xSpeed) {
        scales.xSpeed.min = spMin;
        scales.xSpeed.max = spMax;
        scales.xSpeed.ticks = { ...(scales.xSpeed.ticks ?? {}), stepSize: spStep };
      }

      // cache for tick styling on speed axis
      this.xCenterSpeed = sAvg;
      this.xStepSpeed = spStep;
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
      const yScale = chart.options.scales as unknown as { y?: { min?: number; max?: number; ticks?: { stepSize?: number; count?: number } } };
      if (yScale.y) {
        yScale.y.min = 0;
        yScale.y.max = windowMs;
      }
      // Explicit step per selected window
      let step: number;
      const fmt = this.datasetConfig?.timeScaleFormat;
      switch (fmt) {
        case 'Last Minute':
          step = 15_000; // 15 seconds
          break;
        case 'Last 5 Minutes':
          step = 60_000; // 1 minute
          break;
        case 'Last 30 Minutes':
          step = 5 * 60_000; // 5 minutes
          break;
        default:
          // fallback keeps 6 ticks => 5 intervals
          step = windowMs / 5;
          break;
      }
      if (yScale.y) {
        const ticksCopy = { ...(yScale.y.ticks ?? {}) } as { stepSize?: number; count?: number };
        delete ticksCopy.count;
        ticksCopy.stepSize = step;
        yScale.y.ticks = ticksCopy;
      }
    }
  }

  private getWindowMs(fmt: TimeScaleFormat | undefined): number {
    switch (fmt) {
      case 'Last 30 Minutes':
        return 30 * 60_000;
      case 'Last 5 Minutes':
        return 5 * 60_000;
      case 'Last Minute':
        return 60_000;
      default:
        return 60_000; // fallback 1 minute
    }
  }

  private lineGradientForAxis(ctx: CanvasRenderingContext2D, chart: Chart, axisKey: 'x' | 'xSpeed'): CanvasGradient | null {
    const chartArea = chart.chartArea as ChartArea | undefined;
    if (!chartArea) return null;
    const scale = chart.scales?.[axisKey] as (Scale | undefined);
    if (!scale) return null;
    const scales = chart.options?.scales as Record<string, { min?: number; max?: number }> | undefined;
    const sAny = scale as unknown as { min?: number; max?: number };
    const min = (scales?.[axisKey]?.min as number | undefined) ?? sAny.min;
    const max = (scales?.[axisKey]?.max as number | undefined) ?? sAny.max;
    if (typeof min !== 'number' || typeof max !== 'number' || !isFinite(min) || !isFinite(max)) return null;
    const center = (min + max) / 2;
    const centerPx = scale.getPixelForValue(center);
    const offset = Math.max(0, Math.min(1, (centerPx - chartArea.left) / chartArea.width));
    const gradient = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
    gradient.addColorStop(0, this.theme().port);
    gradient.addColorStop(offset, this.theme().port);
    gradient.addColorStop(offset, this.theme().starboard);
    gradient.addColorStop(1, this.theme().starboard);
    return gradient;
  }

  private setDatasetsColors(): void {
    this.lineChartData.datasets.forEach((dataset) => {
      if (dataset.label === 'Value') {
        dataset.borderColor = this.getThemeColors().valueLine;
        dataset.backgroundColor = this.getThemeColors().valueFill;
      }
      if (dataset.label === 'Value Speed') {
        dataset.borderColor = this.getThemeColors().valueLine;
        dataset.backgroundColor = this.getThemeColors().valueFill;
      }
    });
  }

  private getThemeColors(): IChartColors {
    const widgetColor = this.runtime?.options()?.color;
    const theme = this.theme();
    const colors: IChartColors = {
      valueLine: '',
      valueFill: '',
      averageLine: '',
      averageFill: '',
      averageChartLine: '',
      chartLabel: '',
      chartValue: ''
    };

    switch (widgetColor) {
      case "contrast":
        colors.valueLine = theme.contrastDim;
        colors.valueFill = theme.contrastDimmer;
        colors.averageLine = theme.contrast;
        colors.averageFill = theme.contrast;
        colors.chartValue = theme.contrast;
        colors.averageChartLine = theme.contrast;
        colors.chartLabel = theme.contrastDim;
        break;
      case "blue":
        colors.valueLine = theme.blueDim;
        colors.valueFill = theme.blueDimmer;
        colors.averageLine = theme.blue;
        colors.averageFill = theme.blue;
        colors.chartValue = theme.blue;
        colors.averageChartLine = theme.blueDim;
        colors.chartLabel = theme.blueDim;
        break;
      case "green":
        colors.valueLine = theme.greenDim;
        colors.valueFill = theme.greenDimmer;
        colors.averageLine = theme.green;
        colors.averageFill = theme.green;
        colors.chartValue = theme.green;
        colors.averageChartLine = theme.greenDim;
        colors.chartLabel = theme.greenDim;
        break;
      case "pink":
        colors.valueLine = theme.pinkDim;
        colors.valueFill = theme.pinkDimmer;
        colors.averageLine = theme.pink;
        colors.averageFill = theme.pink;
        colors.chartValue = theme.pink;
        colors.averageChartLine = theme.pinkDim;
        colors.chartLabel = theme.pinkDim;
        break;
      case "orange":
        colors.valueLine = theme.orangeDim;
        colors.valueFill = theme.orangeDimmer;
        colors.averageLine = theme.orange;
        colors.averageFill = theme.orange;
        colors.chartValue = theme.orange;
        colors.averageChartLine = theme.orangeDim;
        colors.chartLabel = theme.orangeDim;
        break;
      case "purple":
        colors.valueLine = theme.purpleDim;
        colors.valueFill = theme.purpleDimmer;
        colors.averageLine = theme.purple;
        colors.averageFill = theme.purple;
        colors.chartValue = theme.purple;
        colors.averageChartLine = theme.purpleDim;
        colors.chartLabel = theme.purpleDim;
        break;
      case "grey":
        colors.valueLine = theme.greyDim;
        colors.valueFill = theme.greyDimmer;
        colors.averageLine = theme.grey;
        colors.averageFill = theme.grey;
        colors.chartValue = theme.grey;
        colors.averageChartLine = theme.greyDim;
        colors.chartLabel = theme.greyDim;
        break;
      case "yellow":
        colors.valueLine = theme.yellowDim;
        colors.valueFill = theme.yellowDimmer;
        colors.averageLine = theme.yellow;
        colors.averageFill = theme.yellow;
        colors.chartValue = theme.yellow;
        colors.averageChartLine = theme.yellowDim;
        colors.chartLabel = theme.yellowDim;
        break;
    }
    return colors;
  }

  // Helper: robust near-equality to avoid suppressing non-target ticks
  private nearlyEqual(a: number, b: number, eps = 1e-6): boolean {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    const scale = Math.max(1, Math.max(Math.abs(a), Math.abs(b)));
    return Math.abs(a - b) <= eps * scale;
  }

  // Helper: resolve tick color from scale ticks.color (string or function)
  private resolveTickColor(chart: Chart, scale: Scale, tickValue: number): string {
    const ticksOpt = (scale.options as unknown as { ticks?: { color?: string | ((ctx: { chart: Chart; scale: Scale; tick: { value: number } }) => string | undefined) } }).ticks;
    const col = ticksOpt?.color;
    if (typeof col === 'function') {
      const resolved = (col as (ctx: { chart: Chart; scale: Scale; tick: { value: number } }) => string | undefined)({ chart, scale, tick: { value: tickValue } });
      return resolved ?? Chart.defaults.color as string;
    }
    return typeof col === 'string' ? col : (Chart.defaults.color as string);
  }

  /** Height kept for the top axis labels: one line of the bold centre label, plus a small gap. */
  private topAxisHeight(): number {
    return Math.round(this.axisFontPx(20) * 1.2) + 4;
  }

  /**
   * Top axis labels, all on one baseline at the top of the axis: the edges aligned inward, the
   * others centred, the centre bold. The outer edge label (`outer`: the chart's left or right
   * edge) sits flush with the edge; the one at the middle divider 5 px in. In sparse mode only
   * the edges and the centre.
   */
  private drawTopAxisLabels(chart: Chart, scale: Scale, min: number, max: number, format: (v: number) => string,
    outer: 'left' | 'right'): void {
    const inset = (side: 'left' | 'right') => side === outer ? 0 : 5;
    const ctx = chart.ctx as CanvasRenderingContext2D;
    // Shared baseline, under the (larger) bold centre label.
    const y = scale.top + 2 + Math.round(this.axisFontPx(20) * 0.95);
    const sparse = this.xSparse();
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i <= 4; i++) {
      if (sparse && (i === 1 || i === 3)) continue;
      const value = min + (max - min) * i / 4;
      const px = scale.getPixelForValue(value);
      const centre = i === 2;
      ctx.font = `${centre ? 'bold' : 'normal'} ${this.axisFontPx(centre ? 20 : 18)}px ${this.fontFamily}`;
      ctx.fillStyle = centre ? this.theme().contrastDim : this.resolveTickColor(chart, scale, value);
      ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
      ctx.fillText(format(value), px + (i === 0 ? inset('left') : i === 4 ? -inset('right') : 0), y);
    }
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
    const canvas = this.widgetDataChart?.()?.nativeElement as HTMLCanvasElement | undefined;
    this.canvasService.releaseCanvas(canvas, { clear: true, removeFromDom: true });
  }
}

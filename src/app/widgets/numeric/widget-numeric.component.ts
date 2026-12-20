import { Component, OnDestroy, AfterViewInit, inject, signal, viewChild, effect, untracked, input, computed } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { MinichartComponent } from '../../widget-kit/charts/minichart/minichart.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { IPathUpdate } from '../../core/services/data.service';
import { WidgetDatasetOrchestratorService } from '../../core/services/widget-dataset-orchestrator.service';
import { ITheme } from '../../core/services/app-service';
import { paletteColorVar, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { UnitsService } from '../../core/services/units.service';
import { fontsVersion, readingPattern, textWidthEm } from '../../core/utils/widget-text.util';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetFitTextComponent } from '../../widget-kit/layout/widget-fit-text/widget-fit-text.component';

/** Units shown without a unit label (percent values carry their own '%'). */
const NO_UNIT_LABEL = ['unitless', 'percent', 'percentraw', 'ratio', 'latitudeSec', 'latitudeMin', 'longitudeSec', 'longitudeMin'];
/** Units whose value arrives already formatted as text. */
const PREFORMATTED = ['latitudeSec', 'latitudeMin', 'longitudeSec', 'longitudeMin', 'D HH:MM:SS'];

@Component({
  selector: 'widget-numeric',
  templateUrl: './widget-numeric.component.html',
  styleUrls: ['./widget-numeric.component.scss'],
  imports: [MinichartComponent, WidgetLayoutComponent, WidgetFitTextComponent],
  host: {
    '[style.--unit-em]': 'unitEm()',
    '[style.--minmax-em]': 'minMaxEm()'
  }
})
export class WidgetNumericComponent implements AfterViewInit, OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: true,
    displayName: 'Gauge Label',
    filterSelfPaths: true,
    paths: {
      "numericPath": {
        description: "Numeric Data",
        path: null,
        source: null,
        pathType: "number",
        suppressBootstrapNull: true,
        isPathConfigurable: true,
        convertUnitTo: "unitless",
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: null,
        sampleTime: 500
      }
    },
    showMax: false,
    showMin: false,
    numDecimal: 1,
    showMiniChart: false,
    yScaleMin: 0,
    yScaleMax: 10,
    inverseYAxis: false,
    verticalChart: false,
    color: 'contrast',
    ignoreZones: false
  };
  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly stream = inject(WidgetDataDirective);
  private readonly datasetLifecycle = inject(WidgetDatasetOrchestratorService);
  private readonly unitsService = inject(UnitsService);
  protected miniChart = viewChild(MinichartComponent);

  private readonly dataValue = signal<number | string | null>(null);
  private readonly minValue = signal<number | null>(null);
  private readonly maxValue = signal<number | null>(null);
  private readonly pathDataState = signal<TState | null>(null);
  private streamRegistered = false;
  private isDestroyed = false;
  private lastSubscriptionSignature: string | null = null;
  private readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetNumericComponent.DEFAULT_CONFIG);
  private readonly numericPathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined;
    return paths?.numericPath;
  });
  private readonly unitKey = computed(() => this.numericPathConfig()?.convertUnitTo ?? '');
  protected readonly showMiniChart = computed(() => !!this.normalizedConfig().showMiniChart);

  protected readonly displayName = computed(() => this.normalizedConfig().displayName ?? '');
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.normalizedConfig().color ?? 'contrast');
  /** Value: zone colour for alert states; nominal keeps the widget colour, as in KIP. */
  protected readonly valueColor = computed(() => {
    const state = this.pathDataState();
    return resolveZoneAwareColor(state === States.Nominal ? null : state, paletteColorVar(this.colorRole()), this.theme(), !!this.normalizedConfig().ignoreZones);
  });

  protected readonly unit = computed(() => NO_UNIT_LABEL.includes(this.unitKey()) ? '' : this.unitsService.getSymbol(this.unitKey()));
  /** The degree sign is shown beside the value, as in the other widgets, not under it. */
  protected readonly isDegree = computed(() => this.unit() === '°');

  protected readonly valueText = computed(() => {
    const v = this.dataValue();
    if (v === null) return '--';
    if (typeof v !== 'number' || PREFORMATTED.includes(this.unitKey())) return String(v);
    return this.applyDecorations(v.toFixed(this.normalizedConfig().numDecimal ?? 1));
  });

  protected readonly minMaxText = computed(() => {
    const cfg = this.normalizedConfig();
    const decimals = cfg.numDecimal ?? 1;
    const fmt = (v: number | null) => v == null ? '--' : this.applyDecorations(v.toFixed(decimals));
    const parts: string[] = [];
    if (cfg.showMin) parts.push(`Min: ${fmt(this.minValue())}`);
    if (cfg.showMax) parts.push(`Max: ${fmt(this.maxValue())}`);
    return parts.join(' ');
  });

  /**
   * Text widths in em, for the CSS font sizes of the unit and of min / max (digits
   * as 8, so the size doesn't jump with each value).
   */
  protected readonly unitEm = computed(() => { fontsVersion(); return textWidthEm(this.unit(), 'bold'); });
  protected readonly minMaxEm = computed(() => { fontsVersion(); return textWidthEm(readingPattern(this.minMaxText()), 'normal'); });

  private subscriptionSignature = computed(() => {
    const pathCfg = this.numericPathConfig();
    if (!pathCfg?.path) return null;
    const src = (pathCfg.source?.trim() || 'default');
    return [
      pathCfg.path,
      pathCfg.pathType,
      pathCfg.sampleTime,
      pathCfg.convertUnitTo,
      src,
      pathCfg.suppressBootstrapNull ? '1' : '0'
    ].join('|');
  });

  private onNumericValue = (newValue: IPathUpdate) => {
    const value = newValue.data.value as number | string | null;
    this.dataValue.set(value ?? null);
    if (typeof value === 'number') {
      const min = this.minValue();
      const max = this.maxValue();
      if (min === null || value < min) this.minValue.set(value);
      if (max === null || value > max) this.maxValue.set(value);
    }
    if (newValue.state !== this.pathDataState()) {
      this.pathDataState.set((newValue.state as TState) ?? null);
    }
  };

  constructor() {
    effect(() => {
      const sig = this.subscriptionSignature();
      untracked(() => {
        if (this.isDestroyed) return;

        // Guard: if subscription signature unchanged and already subscribed, skip
        if (sig === this.lastSubscriptionSignature && this.streamRegistered) {
          return;
        }

        // Subscription changed: reset state and subscribe
        this.minValue.set(null);
        this.maxValue.set(null);
        this.dataValue.set(null);
        this.pathDataState.set(null);
        this.lastSubscriptionSignature = sig;

        if (sig) {
          this.stream?.observe('numericPath', this.onNumericValue);
          this.streamRegistered = true;
        }
      });
    });

    // Before the chart effect: the chart starts only when its dataset exists.
    effect(() => {
      const id = this.id();
      const show = this.showMiniChart();
      const path = this.numericPathConfig()?.path;
      const source = this.numericPathConfig()?.source ?? 'default';
      untracked(() => {
        if (!show) {
          this.datasetLifecycle.removeDatasetIfExists(id, true);
        } else if (path) {
          this.datasetLifecycle.syncNumericMiniChartDataset(id, path, source);
        }
      });
    });

    effect(() => {
      const show = this.showMiniChart();
      const chart = this.miniChart();
      const cfg = this.normalizedConfig();
      const pathInfo = this.numericPathConfig();
      const miniChartSignature = [
        cfg?.showMiniChart ? '1' : '0',
        pathInfo?.path ?? '',
        pathInfo?.source ?? 'default',
        pathInfo?.convertUnitTo ?? '',
        cfg?.numDecimal ?? '',
        cfg?.yScaleMin ?? '',
        cfg?.yScaleMax ?? '',
        cfg?.inverseYAxis ? '1' : '0',
        cfg?.verticalChart ? '1' : '0',
        cfg?.color ?? ''
      ].join('|');
      if (!miniChartSignature) return;
      if (!show) return;
      if (!chart) return; // will re-run when present
      this.setMiniChart();
      chart.startChart();
    });
  }

  ngAfterViewInit(): void {
    if (this.isDestroyed) return;

    // Effects will auto-run when subscriptionSignature is first accessed
    // This is a sanity check in case subscription effect hasn't fired yet
    if (!this.streamRegistered && this.subscriptionSignature()) {
      this.stream?.observe('numericPath', this.onNumericValue);
      this.streamRegistered = true;
    }
  }

  private setMiniChart(): void {
    const chart = this.miniChart();
    const cfg = this.normalizedConfig();
    const pathInfo = this.numericPathConfig();
    if (!chart) return;

    chart.dataPath = pathInfo?.path ?? null;
    chart.dataSource = pathInfo?.source ?? 'default';
    chart.color = cfg.color ?? 'contrast';
    chart.convertUnitTo = pathInfo?.convertUnitTo ?? null;
    chart.numDecimal = cfg.numDecimal ?? null;
    chart.yScaleMin = cfg.yScaleMin ?? null;
    chart.yScaleMax = cfg.yScaleMax ?? null;
    chart.inverseYAxis = cfg.inverseYAxis ?? false;
    chart.verticalChart = cfg.verticalChart ?? null;
    chart.datasetUUID = this.id();
  }

  private applyDecorations(txtValue: string): string {
    switch (this.unitKey()) {
      case 'percent':
      case 'percentraw':
        txtValue += '%';
        break;
    }
    return txtValue;
  }

  // The mini-chart dataset outlives the component: it keeps recording while another dashboard is
  // shown, and is removed with the widget (dashboard) or when the mini-chart is turned off.
  ngOnDestroy(): void {
    this.isDestroyed = true;
  }
}

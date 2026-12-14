import { Component, OnDestroy, AfterViewInit, inject, signal, viewChild, effect, untracked, input, computed } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { MinichartComponent } from '../minichart/minichart.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { IPathUpdate } from '../../core/services/data.service';
import { WidgetDatasetOrchestratorService } from '../../core/services/widget-dataset-orchestrator.service';
import { ITheme } from '../../core/services/app-service';
import { dimColor, getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { UnitsService } from '../../core/services/units.service';
import { fontsVersion, readingPattern, textWidthEm } from '../../core/utils/widget-text.util';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { WidgetFitTextComponent } from '../../core/components/widget-fit-text/widget-fit-text.component';

/** Units shown without a unit label (percent values carry their own '%'). */
const NO_UNIT_LABEL = ['unitless', 'percent', 'percentraw', 'ratio', 'latitudeSec', 'latitudeMin', 'longitudeSec', 'longitudeMin'];
/** Units whose value arrives already formatted as text. */
const PREFORMATTED = ['latitudeSec', 'latitudeMin', 'longitudeSec', 'longitudeMin', 'D HH:MM:SS'];

@Component({
  selector: 'widget-numeric',
  templateUrl: './widget-numeric.component.html',
  styleUrls: ['./widget-numeric.component.scss'],
  imports: [MinichartComponent, WidgetTitleComponent, WidgetFitTextComponent],
  host: {
    '[class.has-unit]': '!!unit()',
    '[class.has-minmax]': '!!minMaxText()',
    '[style.--title-em]': 'titleEm()',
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
    enableTimeout: false,
    dataTimeout: 5,
    ignoreZones: false
  };
  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly stream = inject(WidgetStreamsDirective);
  private readonly datasetLifecycle = inject(WidgetDatasetOrchestratorService);
  private readonly unitsService = inject(UnitsService);
  protected miniChart = viewChild(MinichartComponent);

  protected showMiniChart = signal<boolean>(false);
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

  protected readonly displayName = computed(() => this.normalizedConfig().displayName ?? '');
  private readonly palette = computed(() => getColors(this.normalizedConfig().color ?? 'contrast', this.theme()));
  protected readonly labelColor = computed(() => this.palette().dim);
  /** Widget colour: unit and min / max. */
  protected readonly baseColor = computed(() => this.palette().color);
  /** Value: zone colour for alert states; nominal keeps the widget colour, as in KIP. */
  protected readonly valueColor = computed(() => {
    const state = this.pathDataState();
    return resolveZoneAwareColor(state === States.Nominal ? null : state, this.baseColor(), this.theme(), !!this.normalizedConfig().ignoreZones);
  });
  /** Unit and min / max: one tone lower than the widget colour. Zones colour the value only. */
  protected readonly unitColor = computed(() => dimColor(this.baseColor(), this.theme()));

  protected readonly unit = computed(() => NO_UNIT_LABEL.includes(this.unitKey()) ? '' : this.unitsService.getSymbol(this.unitKey()));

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
   * Text widths in em, for the CSS font sizes of the title-sized unit and of min / max (digits
   * as 8, so the size doesn't jump with each value).
   */
  protected readonly titleEm = computed(() => { fontsVersion(); return textWidthEm(this.displayName(), 'normal'); });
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
    this.showMiniChart.set(this.normalizedConfig().showMiniChart ?? false);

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
          this.manageDatasetAndChart();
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
      this.manageDatasetAndChart();
    }
  }

  private manageDatasetAndChart(): void {
    const cfg = this.normalizedConfig();
    const pathInfo = this.numericPathConfig();
    const show = !!cfg.showMiniChart;
    this.showMiniChart.set(show);
    if (!show) {
      this.datasetLifecycle.removeDatasetIfExists(this.id(), false);
      return;
    }
    if (!pathInfo || !pathInfo.path) return;
    const source = pathInfo.source ?? 'default';
    this.datasetLifecycle.syncNumericMiniChartDataset(this.id(), pathInfo.path, source);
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

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.datasetLifecycle.removeDatasetIfExists(this.id(), false);
  }
}

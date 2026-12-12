import { Component, effect, inject, input, untracked, computed, signal } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig, IDataHighlight } from '../../core/interfaces/widgets-interface';
import { adjustLinearScaleAndMajorTicks, IScale } from '../../core/utils/dataScales.util';
import { States } from '../../core/interfaces/signalk-interfaces';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { effectiveZoneState, getColors, zoneValueColor, zoneShapeColor } from '../../core/utils/themeColors.utils';
import { barGaugeStatePill } from '../bar-gauge/bar-gauge-state.util';
import { unitSymbol } from '../../core/utils/unit-symbol.util';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { WidgetMetadataDirective } from '../../core/directives/widget-metadata.directive';
import { UnitsService } from '../../core/services/units.service';
import { ITheme } from '../../core/services/app-service';
import { SvgDialGaugeComponent } from '../svg-dial-gauge/svg-dial-gauge.component';

@Component({
  selector: 'widget-gauge-ng-radial',
  templateUrl: './widget-gauge-ng-radial.component.html',
  styleUrls: ['./widget-gauge-ng-radial.component.scss'],
  imports: [SvgDialGaugeComponent]
})
export class WidgetGaugeNgRadialComponent {
  // Functional Host2 inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Host2 directives (applied by host container)
  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly metadata = inject(WidgetMetadataDirective);
  private readonly unitsService = inject(UnitsService);

  // Static default configuration (legacy parity)
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: true,
    displayName: 'Gauge Label',
    filterSelfPaths: true,
    paths: {
      gaugePath: {
        description: 'Numeric Data',
        path: null,
        source: null,
        pathType: 'number',
        suppressBootstrapNull: true,
        isPathConfigurable: true,
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: null,
        convertUnitTo: 'unitless',
        sampleTime: 500
      }
    },
    displayScale: { lower: 0, upper: 100, type: 'linear' },
    gauge: {
      type: 'ngRadial',
      subType: 'measuring',
      highlightsWidth: 5,
      scaleStart: 180,
      barStartPosition: 'left',
      enableTicks: true,
      enableProgressbar: true,
      enableNeedle: true,
      needleStyle: 'floating'
    },
    numInt: 1,
    numDecimal: 0,
    enableTimeout: false,
    color: 'contrast',
    dataTimeout: 5,
    ignoreZones: false,
    zoneColoring: 'jump',
    zoneBlendDistance: null
  };

  // Reactive state
  /** Raw (clamped) value; undefined until the first datapoint arrives. */
  protected value = signal<number | null | undefined>(undefined);
  protected shouldRenderGauge = computed(() => this.value() !== undefined);
  private pathDataState = signal<States | null>(null);
  /** Animations start after the first value so the dial doesn't sweep in on load. */
  private hasFirstValue = signal(false);

  protected normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetGaugeNgRadialComponent.DEFAULT_CONFIG);
  private gaugePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined;
    return paths?.gaugePath;
  });

  protected isCapacity = computed(() => this.normalizedConfig().gauge?.subType === 'capacity');

  protected scale = computed<IScale>(() => {
    const cfg = this.normalizedConfig();
    const lower = cfg.displayScale?.lower ?? 0;
    const upper = cfg.displayScale?.upper ?? 100;
    if (this.isCapacity()) return { min: lower, max: upper, majorTicks: [] };
    return adjustLinearScaleAndMajorTicks(lower, upper, false);
  });

  protected highlights = computed<IDataHighlight[]>(() => {
    const zones = this.metadata.zones();
    const cfg = this.normalizedConfig();
    const theme = this.theme();
    const pathCfg = this.gaugePathConfig();

    if (!zones?.length || !theme || cfg.ignoreZones || this.isCapacity() || !pathCfg) return [];
    const scale = this.scale();
    return getHighlights(zones, theme, pathCfg.convertUnitTo ?? '', this.unitsService, scale.min, scale.max);
  });

  protected displayName = computed(() => this.normalizedConfig().displayName ?? 'Gauge Label');

  protected unitLabel = computed(() => unitSymbol(this.gaugePathConfig()?.convertUnitTo));

  protected valueText = computed(() => {
    const v = this.value();
    if (v == null) return '--';
    return v.toFixed(this.normalizedConfig().numDecimal ?? 0);
  });

  /** Zone cue (pill + glow) while the value is in an alerting zone, whatever the zone colouring mode. */
  private readonly statePill = computed(() => this.normalizedConfig().ignoreZones ? null
    : barGaugeStatePill(effectiveZoneState(this.value(), this.pathDataState(), this.highlights(), this.theme()), this.theme()));
  protected readonly stateLabel = computed(() => this.statePill()?.label ?? '');
  protected readonly stateColor = computed(() => this.statePill()?.color ?? '');
  /** Glow on the arc in the zone's shape shade. */
  protected readonly glowColor = computed(() => this.statePill()?.fill ?? '');
  /** Zone bands drawn on the track: shapes, so alert / warn use their shape shade. */
  protected readonly zoneBands = computed(() => this.highlights().map(h => ({ ...h, color: zoneShapeColor(h.color, this.theme()) })));

  /** Colour for a base widget colour, following the zone colouring mode (off / jump / blend). */
  private zoneColorFor(base: string, shape = false): string {
    const cfg = this.normalizedConfig();
    return zoneValueColor({
      value: this.value(),
      state: this.pathDataState(),
      highlights: this.highlights(),
      base,
      theme: this.theme(),
      mode: cfg.ignoreZones ? 'off' : cfg.zoneColoring ?? 'jump',
      blendDistance: cfg.zoneBlendDistance,
      shape,
    });
  }

  protected barColor = computed(() => {
    const theme = this.theme();
    if (!theme) return '';
    const palette = getColors(this.normalizedConfig().color ?? 'contrast', theme);
    return this.zoneColorFor(this.isCapacity() ? palette.dim : palette.fill, true);
  });

  protected valueColor = computed(() => {
    const theme = this.theme();
    if (!theme) return '';
    return this.zoneColorFor(getColors(this.normalizedConfig().color ?? 'contrast', theme).color);
  });

  protected animationMs = computed(() => this.hasFirstValue()
    ? Math.max(0, (this.gaugePathConfig()?.sampleTime ?? 500) - 25)
    : 0);

  constructor() {
    // Data subscription effect
    effect(() => {
      const cfg = this.normalizedConfig();
      const theme = this.theme();
      const pathCfg = this.gaugePathConfig();
      if (!theme || !pathCfg?.path) return;

      untracked(() => this.streams.observe('gaugePath', path => {
        if (path.state !== this.pathDataState()) {
          this.pathDataState.set((path.state as States) || null);
        }

        const raw = (path?.data?.value as number) ?? null;
        if (raw == null) {
          this.value.set(null);
        } else {
          const lower = cfg.displayScale?.lower ?? 0;
          const upper = cfg.displayScale?.upper ?? 100;
          this.value.set(Math.min(Math.max(raw, lower), upper));
        }
        if (!this.hasFirstValue()) {
          requestAnimationFrame(() => this.hasFirstValue.set(true));
        }
      }));
    });

    // Metadata observation (idempotent) – only when zones not ignored
    effect(() => {
      const cfg = this.normalizedConfig();
      if (cfg.ignoreZones) return;
      untracked(() => this.metadata.observe('gaugePath'));
    });
  }
}

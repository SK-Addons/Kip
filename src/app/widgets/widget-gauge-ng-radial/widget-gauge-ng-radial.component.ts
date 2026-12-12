import { Component, effect, inject, input, untracked, computed, signal } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig, IDataHighlight } from '../../core/interfaces/widgets-interface';
import { adjustLinearScaleAndMajorTicks, IScale } from '../../core/utils/dataScales.util';
import { States } from '../../core/interfaces/signalk-interfaces';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { getColors } from '../../core/utils/themeColors.utils';
import { formatFixed } from '../../core/utils/number-format.util';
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
    ignoreZones: false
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

  protected unitLabel = computed(() => this.unitsService.getSymbol(this.gaugePathConfig()?.convertUnitTo));

  protected valueText = computed(() => {
    const v = this.value();
    if (v == null) return '--';
    const cfg = this.normalizedConfig();
    return formatFixed(v, cfg.numInt ?? 1, cfg.numDecimal ?? 0);
  });

  /** Zone colour for the current state (like KIP's canvas gauge), or the given colour. */
  private zoneColorFor(base: string): string {
    const theme = this.theme();
    if (!theme || this.normalizedConfig().ignoreZones) return base;
    switch (this.pathDataState()) {
      case States.Emergency: return theme.zoneEmergency;
      case States.Alarm: return theme.zoneAlarm;
      case States.Warn: return theme.zoneWarn;
      case States.Alert: return theme.zoneAlert;
      default: return base;
    }
  }

  /** Bar and needle: the widget colour, dimmed for capacity rings. */
  protected barColor = computed(() => {
    const theme = this.theme();
    if (!theme) return '';
    const palette = getColors(this.normalizedConfig().color ?? 'contrast', theme);
    return this.zoneColorFor(this.isCapacity() ? palette.dim : palette.color);
  });

  /** Ring around the dial face: dim shade of the widget colour. */
  protected scaleColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.normalizedConfig().color ?? 'contrast', theme).dim : '';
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

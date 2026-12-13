/**
 * Responsibilities:
 *  - Reactive config via WidgetRuntimeDirective
 *  - Data subscription via WidgetStreamsDirective
 *  - Zones metadata via WidgetMetadataDirective (highlights + state colors)
 */
import { Component, effect, input, inject, untracked, computed, signal } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig, IDataHighlight } from '../../core/interfaces/widgets-interface';
import { adjustLinearScaleAndMajorTicks, IScale } from '../../core/utils/dataScales.util';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { dimColor, getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { gaugeTweenMs } from '../../core/utils/widget-tween.util';
import { formatFixed } from '../../core/utils/number-format.util';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { WidgetMetadataDirective } from '../../core/directives/widget-metadata.directive';
import { UnitsService } from '../../core/services/units.service';
import { ITheme } from '../../core/services/app-service';
import { BarGaugeComponent } from '../bar-gauge/bar-gauge.component';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';

@Component({
  selector: 'widget-gauge-ng-linear',
  templateUrl: './widget-gauge-ng-linear.component.html',
  styleUrls: ['./widget-gauge-ng-linear.component.scss'],
  imports: [BarGaugeComponent, WidgetTitleComponent]
})
export class WidgetGaugeNgLinearComponent {
  // Host2 functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Inject directives/services
  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly metadata = inject(WidgetMetadataDirective);
  private readonly unitsService = inject(UnitsService);

  // Static default config (legacy parity)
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
      type: 'ngLinear',
      subType: 'vertical', // vertical | horizontal
      highlightsWidth: 5,
      enableTicks: true,
      enableNeedle: false
    },
    numInt: 1,
    numDecimal: 0,
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5,
    ignoreZones: false
  };

  // Reactive presentation
  /** Clamped value; undefined until the first datapoint arrives, null when the path has no value. */
  protected value = signal<number | null | undefined>(undefined);
  protected shouldRenderGauge = computed(() => this.value() !== undefined);
  private currentState = signal<string>(States.Normal);

  protected normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetGaugeNgLinearComponent.DEFAULT_CONFIG);
  private gaugePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined;
    return paths?.gaugePath;
  });
  private lower = computed(() => this.normalizedConfig().displayScale?.lower ?? 0);
  private upper = computed(() => this.normalizedConfig().displayScale?.upper ?? 100);

  /** Tick values; bar-gauge shows them only when ticks are enabled. */
  protected scale = computed<IScale>(() => adjustLinearScaleAndMajorTicks(this.lower(), this.upper()));
  protected highlights = computed<IDataHighlight[]>(() => {
    const zones = this.metadata.zones();
    const cfg = this.normalizedConfig();
    const theme = this.theme();
    const gaugePathCfg = this.gaugePathConfig();

    if (!zones?.length || !theme || cfg.ignoreZones || !gaugePathCfg) return [];
    return getHighlights(zones, theme, gaugePathCfg.convertUnitTo ?? '', this.unitsService, this.scale().min, this.scale().max);
  });
  protected displayName = computed(() => this.normalizedConfig().displayName || 'Gauge Label');
  protected unit = computed(() => this.unitsService.getSymbol(this.gaugePathConfig()?.convertUnitTo));

  protected valueText = computed(() => {
    const v = this.value();
    const cfg = this.normalizedConfig();
    return v == null ? '--' : formatFixed(v, cfg.numInt ?? 1, cfg.numDecimal ?? 0);
  });

  /** Bar, marker and value: the widget colour, or the zone colour for the state Signal K sends. */
  /** Unit: one tone lower than the value, following its colour (zones included). */
  protected readonly unitColor = computed(() => dimColor(this.barColor(), this.theme()));

  protected barColor = computed(() => {
    const theme = this.theme();
    if (!theme) return '';
    const cfg = this.normalizedConfig();
    return resolveZoneAwareColor(this.currentState() as TState, getColors(cfg.color ?? 'contrast', theme).color, theme, !!cfg.ignoreZones);
  });

  protected labelColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors('contrast', theme).dim : '';
  });

  protected animationMs = computed(() => gaugeTweenMs(this.gaugePathConfig()?.sampleTime));

  constructor() {
    // Observe data stream reactively
    effect(() => {
      const theme = this.theme();
      const gaugePathCfg = this.gaugePathConfig();
      const lower = this.lower();
      const upper = this.upper();
      if (!theme || !gaugePathCfg?.path) return;

      untracked(() => this.streams.observe('gaugePath', path => {
        const raw = (path?.data?.value as number) ?? null;
        if (raw == null) {
          this.value.set(null);
        } else {
          this.value.set(Math.min(Math.max(raw, lower), upper));
        }
        if (path.state !== this.currentState()) {
          this.currentState.set(path.state);
        }
      }));
    });

    // Metadata observation
    effect(() => {
      const cfg = this.normalizedConfig();
      if (cfg.ignoreZones) return;
      untracked(() => this.metadata.observe('gaugePath'));
    });
  }
}

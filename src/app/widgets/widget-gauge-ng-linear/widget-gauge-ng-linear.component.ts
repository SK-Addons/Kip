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
import { getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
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
  /** Animations start after the first value so the bar doesn't sweep in on load. */
  private hasFirstValue = signal(false);

  protected normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetGaugeNgLinearComponent.DEFAULT_CONFIG);
  private gaugePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined;
    return paths?.gaugePath;
  });
  private normalizedScale = computed(() => {
    const displayScale = this.normalizedConfig().displayScale ?? WidgetGaugeNgLinearComponent.DEFAULT_CONFIG.displayScale!;
    return {
      ...displayScale,
      lower: displayScale.lower ?? 0,
      upper: displayScale.upper ?? 100,
    };
  });

  protected scale = computed<IScale>(() => {
    const cfg = this.normalizedConfig();
    const displayScale = this.normalizedScale();
    if (cfg.gauge?.enableTicks) {
      return adjustLinearScaleAndMajorTicks(displayScale.lower, displayScale.upper);
    }
    return { min: displayScale.lower, max: displayScale.upper, majorTicks: [] };
  });
  protected highlights = computed<IDataHighlight[]>(() => {
    const zones = this.metadata.zones();
    const cfg = this.normalizedConfig();
    const theme = this.theme();
    const gaugePathCfg = this.gaugePathConfig();

    if (!zones?.length) return [];
    if (!theme) return [];
    if (cfg.ignoreZones) return [];

    if (!gaugePathCfg) return [];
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

  protected animationMs = computed(() => this.hasFirstValue()
    ? Math.max(0, (this.gaugePathConfig()?.sampleTime ?? 500) - 25)
    : 0);

  constructor() {
    // Observe data stream reactively
    effect(() => {
      const theme = this.theme();
      const gaugePathCfg = this.gaugePathConfig();
      const displayScale = this.normalizedScale();
      if (!theme || !gaugePathCfg?.path) return;

      untracked(() => this.streams.observe('gaugePath', path => {
        const raw = (path?.data?.value as number) ?? null;
        if (raw == null) {
          this.value.set(null);
        } else {
          this.value.set(Math.min(Math.max(raw, displayScale.lower), displayScale.upper));
        }
        if (!this.hasFirstValue()) {
          requestAnimationFrame(() => this.hasFirstValue.set(true));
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

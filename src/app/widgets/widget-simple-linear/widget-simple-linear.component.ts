/**
 * Compact Linear: a large value over a thin horizontal bar, drawn with the bar gauge
 * (no ticks, no needle). Zones under the bar; bar and value take the zone colour.
 */
import { Component, effect, signal, inject, input, untracked, computed } from '@angular/core';
import type { IDataHighlight, IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { WidgetMetadataDirective } from '../../core/directives/widget-metadata.directive';
import { getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { formatFixed } from '../../core/utils/number-format.util';
import { UnitsService } from '../../core/services/units.service';
import { States, TState } from '../../core/interfaces/signalk-interfaces';
import { BarGaugeComponent } from '../bar-gauge/bar-gauge.component';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';

@Component({
  selector: 'widget-simple-linear',
  templateUrl: './widget-simple-linear.component.html',
  styleUrls: ['./widget-simple-linear.component.scss'],
  imports: [BarGaugeComponent, WidgetTitleComponent]
})
export class WidgetSimpleLinearComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: true,
    displayName: 'Gauge Label',
    filterSelfPaths: true,
    paths: {
      'gaugePath': {
        description: 'Numeric Data',
        path: null,
        source: null,
        pathType: 'number',
        isPathConfigurable: true,
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: 'V',
        convertUnitTo: 'V',
        sampleTime: 500
      }
    },
    displayScale: { lower: 0, upper: 15, type: 'linear' },
    gauge: { type: 'simpleLinear', unitLabelFormat: 'full' },
    numInt: 1,
    numDecimal: 2,
    ignoreZones: false,
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5
  };

  // Inject directives/services
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly metadata = inject(WidgetMetadataDirective, { optional: true }); // Only used when ignoreZones=false
  private readonly unitsService = inject(UnitsService);

  /** Clamped value; undefined until the first datapoint arrives, null when the path has no value. */
  protected readonly value = signal<number | null | undefined>(undefined);
  protected readonly shouldRenderGauge = computed(() => this.value() !== undefined);
  private readonly currentState = signal<string>(States.Normal);
  /** Animations start after the first value so the bar doesn't sweep in on load. */
  private readonly hasFirstValue = signal(false);

  protected readonly cfg = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetSimpleLinearComponent.DEFAULT_CONFIG);
  protected readonly displayName = computed(() => this.cfg().displayName ?? 'Gauge Label');
  protected readonly min = computed(() => this.cfg().displayScale?.lower ?? 0);
  protected readonly max = computed(() => this.cfg().displayScale?.upper ?? 15);
  private readonly gaugePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.cfg().paths as Record<string, IWidgetPath> | undefined;
    return paths?.gaugePath;
  });

  /** Unit symbol, or its first letter with 'First Letter Only' ('°C' -> 'C'; '%' stays '%'). */
  protected readonly unit = computed(() => {
    const symbol = this.unitsService.getSymbol(this.gaugePathConfig()?.convertUnitTo);
    if (this.cfg().gauge?.unitLabelFormat !== 'abr') return symbol;
    return symbol.match(/\p{L}/u)?.[0] ?? symbol;
  });

  protected readonly valueText = computed(() => {
    const v = this.value();
    const cfg = this.cfg();
    return v == null ? '--' : formatFixed(v, cfg.numInt ?? 1, cfg.numDecimal ?? 2);
  });

  // Computed signal for highlights (zones)
  protected readonly highlights = computed<IDataHighlight[]>(() => {
    const cfg = this.cfg();
    const theme = this.theme();
    const gaugePath = this.gaugePathConfig();
    if (!theme) return [];
    if (cfg.ignoreZones || !this.metadata) return [];
    const zones = this.metadata.zones();
    if (!zones?.length) return [];
    return getHighlights(zones, theme, gaugePath?.convertUnitTo ?? '', this.unitsService, this.min(), this.max());
  });

  /** Bar and value: the widget colour, or the zone colour for the state Signal K sends. */
  protected readonly barColor = computed(() => {
    const theme = this.theme();
    if (!theme) return '';
    const cfg = this.cfg();
    return resolveZoneAwareColor(this.currentState() as TState, getColors(cfg.color ?? 'contrast', theme).color, theme, !!cfg.ignoreZones);
  });

  protected readonly labelColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors('contrast', theme).dim : '';
  });

  protected readonly animationMs = computed(() => this.hasFirstValue()
    ? Math.max(0, (this.gaugePathConfig()?.sampleTime ?? 500) - 25)
    : 0);

  constructor() {
    // Data stream registration
    effect(() => {
      const gaugePath = this.gaugePathConfig();
      const lower = this.min();
      const upper = this.max();
      if (!gaugePath?.path) return;
      untracked(() => this.streams.observe('gaugePath', pkt => {
        const raw = (pkt?.data?.value as number) ?? null;
        this.value.set(raw == null ? null : Math.min(Math.max(raw, lower), upper));
        if (!this.hasFirstValue()) {
          requestAnimationFrame(() => this.hasFirstValue.set(true));
        }
        if (pkt.state !== this.currentState()) {
          this.currentState.set(pkt.state);
        }
      }));
    });

    // Zones metadata observation (only when needed)
    effect(() => {
      const cfg = this.cfg();
      const metadata = this.metadata;
      if (cfg.ignoreZones || !metadata) return;
      untracked(() => metadata.observe('gaugePath'));
    });
  }
}

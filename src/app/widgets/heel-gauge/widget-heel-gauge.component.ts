import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild, viewChildren } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { getColors } from '../../core/utils/themeColors.utils';
import { ITheme } from '../../core/services/app-service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { gaugeTweenMs, interpolateValue, stopTween, tweenTo } from '../../core/utils/widget-tween.util';
import { formatFixed } from '../../core/utils/number-format.util';
import { SvgValueLayout } from '../../core/utils/widget-text.util';
import { range } from '../../widget-kit/gauges/dial-geometry';
import { ARC_SCALE, IArcScale, buildArcScale } from '../../widget-kit/gauges/arc-scale';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';

/** Centre line of the drawing. */
const CX = 200;
/** Room for the value, its degree sign and side label above the coarse band, and the value's font sizes. */
const VALUE_MAX_WIDTH = 180;
const VALUE_SIZE = 50;
const VALUE_MIN_SIZE = 20;
const TWEEN = 'value';

/** An arc scale of the gauge, and the top of its band at a distance from the centre line. */
interface ILevelScale extends IArcScale { topAt: (dx: number) => number; }

/**
 * Scale from min to max, a numeral on each major tick. Its band's outer edge is an arc of radius r
 * through (CX - halfChord, y) and (CX + halfChord, y), bowing downward like a smile; the ticks and
 * numerals hang under it.
 */
function buildScale(min: number, max: number, majorStep: number, minorStep: number, halfChord: number, y: number, r: number): ILevelScale {
  const cy = y - Math.sqrt(r * r - halfChord * halfChord);
  const halfSweep = Math.asin(halfChord / r) * 180 / Math.PI;
  const radius = r - ARC_SCALE.band;
  // 180° is straight down from the arc centre: min on the left, max on the right.
  const scale = buildArcScale({
    cx: CX, cy, radius, min, max, minAngle: 180 + halfSweep, maxAngle: 180 - halfSweep,
    minorStep, majorStep, labels: range(min, max + majorStep / 2, majorStep),
  });
  // The band's inner edge ends short of the half chord, which is on its outer edge.
  const end = halfChord * radius / r;
  return { ...scale, topAt: dx => cy + Math.sqrt(radius * radius - Math.min(dx, end) ** 2) };
}

/** Fine scale, -5 to +5 in half degrees, on a nearly flat arc. */
const FINE_SCALE = buildScale(-5, 5, 1, 0.5, 140, 30, 2400);
/** Coarse scale, -40 to +40 in 5 degree steps, under the value. */
const COARSE_SCALE = buildScale(-40, 40, 10, 5, 160, 140, 400);

/**
 * The viewBox, cut to the drawing's edges (end numerals left and right, fine band on top, coarse
 * numerals at the bottom), so the card padding is the only margin.
 */
const VIEW_BOX = (() => {
  const labels = [FINE_SCALE, COARSE_SCALE].flatMap(s => s.labels);
  const left = Math.min(...labels.map(l => l.x)) - ARC_SCALE.numeralHalfWidth;
  const right = Math.max(...labels.map(l => l.x)) + ARC_SCALE.numeralHalfWidth;
  const top = FINE_SCALE.topAt(Infinity);
  const bottom = Math.max(...labels.map(l => l.y)) + ARC_SCALE.numeralHalfHeight;
  return [left, top, right - left, bottom - top].map(v => v.toFixed(2)).join(' ');
})();

/** Height of the value's digits, in em. */
const DIGIT_HEIGHT = 0.71;

/**
 * Baseline of the value: its digits centred between the fine scale's numerals and the coarse band
 * under the widest value.
 */
const VALUE_Y = (() => {
  const above = Math.max(...FINE_SCALE.labels.map(l => l.y)) + ARC_SCALE.numeralHalfHeight;
  const below = COARSE_SCALE.topAt(VALUE_MAX_WIDTH / 2);
  return Math.round((above + below) / 2 + DIGIT_HEIGHT * VALUE_SIZE / 2);
})();

/**
 * Heel gauge: a fine ±5° scale over a coarse ±40° one, each an arc scale with a needle
 * (widget-kit arc-scale). Geometry is computed once; the needles move with widget-tween
 * and are not bound in the template.
 */
@Component({
  selector: 'widget-heel-gauge',
  templateUrl: './widget-heel-gauge.component.html',
  styleUrls: ['./widget-heel-gauge.component.scss'],
  imports: [WidgetLayoutComponent],
})
export class WidgetHeelGaugeComponent implements OnDestroy {
  // Functional Host2 inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Runtime + streams directives (injected)
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);

  protected readonly cx = CX;
  protected readonly viewBox = VIEW_BOX;
  protected readonly valueY = VALUE_Y;
  /** Fine scale first, then coarse: the needles come in the same order. */
  protected readonly scales = [FINE_SCALE, COARSE_SCALE];

  private readonly container = viewChild.required<ElementRef<SVGSVGElement>>('container');
  private readonly valueEl = viewChild.required<ElementRef<SVGTextElement>>('valueEl');
  private readonly unitEl = viewChild.required<ElementRef<SVGTextElement>>('unitEl');
  private readonly needles = viewChildren<ElementRef<SVGPathElement>>('needle');

  /** Angle currently drawn. */
  private shown: number | null = null;

  /** Heel angle; null until a reading arrives, and while the path sends no number. */
  protected angleDeg = signal<number | null>(null);
  protected readonly angleSide = computed(() => {
    const v = this.angleDeg();
    if (v == null) return '';
    const side = v > 0 ? 'Stbd' : v < 0 ? 'Port' : 'Level';
    return this.runtime.options()?.gauge?.sideLabel ? side : '';
  });
  protected readonly displayValue = computed(() => {
    const v = this.angleDeg();
    if (v == null) return '--';
    const cfg = this.runtime.options();
    return formatFixed(Math.abs(v), cfg?.numInt ?? 1, cfg?.numDecimal ?? 1);
  });

  private readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetHeelGaugeComponent.DEFAULT_CONFIG);
  private readonly anglePathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined;
    return paths?.angle;
  });

  /** Needles and value: the widget colour. */
  protected readonly color = computed(() => {
    const theme = this.theme();
    const cfg = this.runtime.options();
    return theme && cfg ? getColors(cfg.color || 'contrast', theme).color : '';
  });

  /** Needles and degree sign show only with a reading and a colour to draw them in. */
  protected readonly hasValue = computed(() => this.angleDeg() != null && !!this.color());

  protected readonly animationMs = computed(() => gaugeTweenMs(this.anglePathConfig()?.sampleTime));

  // Display name signal (fallback to Heel)
  protected readonly displayName = computed(() => this.runtime.options()?.displayName || 'Heel');
  protected readonly colorRole = computed(() => this.runtime.options()?.color || 'contrast');

  // Static Host2 default config (parity with legacy defaultConfig)
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: true,
    displayName: 'Heel',
    filterSelfPaths: true,
    paths: {
      angle: {
        description: 'Heel / Roll / Other Angle',
        path: 'self.navigation.attitude.roll',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        convertUnitTo: 'deg',
        sampleTime: 1000,
        pathRequired: true
      }
    },
    gauge: {
      type: 'angle',
      invertAngle: false,
      sideLabel: true
    },
    numInt: 1,
    numDecimal: 0,
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5
  };

  constructor() {
    // Observe angle path when config present
    effect(() => {
      const cfg = this.normalizedConfig();
      const angleCfg = this.anglePathConfig();
      if (!angleCfg?.path) return; // nothing to observe if path empty
      // Establish observation outside reactive tracking of angle updates
      untracked(() => this.streams.observe('angle', pkt => {
        const raw = (pkt?.data?.value as number | undefined);
        if (raw == null || !Number.isFinite(raw)) {
          this.angleDeg.set(null);
          return;
        }
        const inv = cfg.gauge?.invertAngle ? -raw : raw;
        this.angleDeg.set(inv);
      }));
    });

    this.placeValue();
    this.animate();
  }

  ngOnDestroy(): void {
    stopTween(this.container().nativeElement, TWEEN);
  }

  /**
   * Like the compass: the digits are centred and the degree sign follows them, then the side
   * label. The value and degree sign shrink if it all doesn't fit above the coarse track.
   */
  private placeValue(): void {
    const layout = new SvgValueLayout({ centerX: CX, maxWidth: VALUE_MAX_WIDTH, minSize: VALUE_MIN_SIZE });
    afterRenderEffect(() => {
      const value = this.valueEl().nativeElement;
      const unit = this.unitEl().nativeElement;
      layout.place(value, unit, this.displayValue(), this.hasValue() ? '°' : '', VALUE_SIZE);
      // The degree sign is raised: bring the side label after it back down to the baseline.
      unit.querySelector('tspan')?.setAttribute('dy', String(-Number(unit.getAttribute('dy'))));
    });
  }

  private animate(): void {
    afterRenderEffect(() => {
      const target = this.angleDeg();
      const duration = this.animationMs();
      // No reading: the needles are hidden where they were, and move from there when one returns.
      if (target == null) return;
      untracked(() => tweenTo(this.container().nativeElement, TWEEN, this.shown, target, duration, interpolateValue, a => this.render(a)));
    });
  }

  private render(angle: number): void {
    this.shown = angle;
    this.needles().forEach((n, i) => this.scales[i].turnNeedle(n.nativeElement, angle));
  }
}

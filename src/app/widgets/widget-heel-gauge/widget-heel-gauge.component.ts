import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild, viewChildren } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { dimColor, getColors } from '../../core/utils/themeColors.utils';
import { ITheme } from '../../core/services/app-service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { gaugeTweenMs, interpolateValue, stopTween, tweenTo } from '../../core/utils/widget-tween.util';
import { formatFixed } from '../../core/utils/number-format.util';
import { formatTicks } from '../../core/utils/dataScales.util';
import { SvgValueLayout, fitSvgText } from '../../core/utils/widget-text.util';
import { ringArc } from '../shared/dial-geometry';

interface IHeelLabel { x: number; y: number; text: string; }

/** One curved scale: everything drawn on it, in viewBox units. */
interface IHeelScale {
  /** Places the track ring (drawn around the arc centre). */
  centre: string;
  track: string;
  marker: string;
  majorTicks: string;
  minorTicks: string;
  labels: IHeelLabel[];
  /** Pointer transform for a value: centred in the track, turned with the arc. */
  pointer: (value: number) => string;
}

/** Centre line of the drawing. */
const CX = 200;
/** Track thickness, inward from the scale line. */
const TRACK_WIDTH = 20;
/**
 * The track runs this far past each scale end so its cut lines up with the outer edge of the
 * 2-wide end ticks (set by eye: half the stroke width alone leaves the ticks proud).
 */
const TRACK_OVERRUN = 2;
/** Tick lengths into the track and out below it. */
const MAJOR_IN = 6;
const MAJOR_OUT = 8;
const MINOR_IN = 3;
const MINOR_OUT = 4;
/** Numerals sit this far below the scale line. */
const LABEL_OFFSET = MAJOR_OUT + 8;
/** Pointer triangle half-width at its top. */
const MARKER_HALF_WIDTH = 9;
/** Title between the scales, and its font sizes (user units). */
const LABEL_MAX_WIDTH = 300;
const LABEL_MAX_SIZE = 25;
const LABEL_MIN_SIZE = 16;
/** Room for the value, its degree sign and side label above the coarse track, and the value's font sizes. */
const VALUE_MAX_WIDTH = 180;
const VALUE_SIZE = 50;
const VALUE_MIN_SIZE = 20;
const TWEEN = 'value';

/**
 * Scale from min to max on an arc of radius r through (CX - halfChord, y) and (CX + halfChord, y),
 * bowing downward like a smile. Angles: 0 = straight down from the arc centre, positive to the right.
 */
function buildScale(min: number, max: number, majorStep: number, minorStep: number, halfChord: number, y: number, r: number): IHeelScale {
  const cy = y - Math.sqrt(r * r - halfChord * halfChord);
  const halfSweep = Math.asin(halfChord / r) * 180 / Math.PI;
  const angleOf = (v: number) => -halfSweep + 2 * halfSweep * (Math.min(Math.max(v, min), max) - min) / (max - min);
  const at = (radius: number, angle: number): [number, number] => {
    const rad = angle * Math.PI / 180;
    return [CX + radius * Math.sin(rad), cy + radius * Math.cos(rad)];
  };

  const majorTicks: string[] = [];
  const minorTicks: string[] = [];
  const labels: { x: number; y: number; v: number }[] = [];
  const steps = Math.round((max - min) / minorStep);
  const majorEvery = Math.round(majorStep / minorStep);
  for (let i = 0; i <= steps; i++) {
    const v = min + i * minorStep;
    const angle = angleOf(v);
    const major = i % majorEvery === 0 || Math.abs(v) < 1e-9;
    const [ix, iy] = at(r - (major ? MAJOR_IN : MINOR_IN), angle);
    const [ox, oy] = at(r + (major ? MAJOR_OUT : MINOR_OUT), angle);
    (major ? majorTicks : minorTicks).push(`M${ix.toFixed(2)} ${iy.toFixed(2)}L${ox.toFixed(2)} ${oy.toFixed(2)}`);
    if (major) {
      const [x, ly] = at(r + LABEL_OFFSET, angle);
      labels.push({ x: Number(x.toFixed(2)), y: Number(ly.toFixed(2)), v: Math.abs(v) });
    }
  }
  const texts = formatTicks(labels.map(l => l.v));

  // d3-shape angles start at 12 o'clock, so the bottom of the circle is 180°.
  const overrun = TRACK_OVERRUN / r * 180 / Math.PI;
  const track = ringArc(r - TRACK_WIDTH, r, 180 - halfSweep - overrun, 180 + halfSweep + overrun);

  // Triangle filling the track, apex on the scale line; its top edge follows the track's inner edge.
  const top = r - TRACK_WIDTH;
  const lift = TRACK_WIDTH / 2 + top - Math.sqrt(top * top - MARKER_HALF_WIDTH ** 2);
  const marker = `M ${-MARKER_HALF_WIDTH},${(-lift).toFixed(3)} A ${top},${top} 0 0,0 ${MARKER_HALF_WIDTH},${(-lift).toFixed(3)} L 0,${TRACK_WIDTH / 2} Z`;

  return {
    centre: `translate(${CX} ${cy.toFixed(3)})`,
    track,
    marker,
    majorTicks: majorTicks.join(''),
    minorTicks: minorTicks.join(''),
    labels: labels.map((l, i) => ({ x: l.x, y: l.y, text: texts[i] })),
    pointer: value => {
      const angle = angleOf(value);
      const [x, py] = at(r - TRACK_WIDTH / 2, angle);
      // Rounded first so a level pointer reads rotate(0.000), not -0.000.
      const turn = Math.round(-angle * 1000) / 1000 || 0;
      return `translate(${x.toFixed(2)} ${py.toFixed(2)}) rotate(${turn.toFixed(3)})`;
    },
  };
}

/** Fine scale, -5 to +5 in half degrees, on a nearly flat arc. */
const FINE_SCALE = buildScale(-5, 5, 1, 0.5, 140, 30, 2400);
/** Coarse scale, -40 to +40 in 5 degree steps, under the title and value. */
const COARSE_SCALE = buildScale(-40, 40, 10, 5, 160, 140, 400);

/**
 * Level gauge: a fine ±5° scale over a coarse ±40° one, each a curved track with a
 * triangle pointer. Geometry is computed once; the pointers move with widget-tween
 * and are not bound in the template.
 */
@Component({
  selector: 'widget-heel-gauge',
  templateUrl: './widget-heel-gauge.component.html',
  styleUrls: ['./widget-heel-gauge.component.scss'],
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
  /** Fine scale first, then coarse: the pointers come in the same order. */
  protected readonly scales = [FINE_SCALE, COARSE_SCALE];

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly labelEl = viewChild.required<ElementRef<SVGTextElement>>('labelEl');
  private readonly valueEl = viewChild.required<ElementRef<SVGTextElement>>('valueEl');
  private readonly unitEl = viewChild.required<ElementRef<SVGTextElement>>('unitEl');
  private readonly pointers = viewChildren<ElementRef<SVGGElement>>('pointer');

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

  /** Pointer and value: the widget colour. */
  protected readonly color = computed(() => {
    const theme = this.theme();
    const cfg = this.runtime.options();
    return theme && cfg ? getColors(cfg.color || 'contrast', theme).color : '';
  });

  /** Pointers and degree sign show only with a reading and a colour to draw them in. */
  protected readonly hasValue = computed(() => this.angleDeg() != null && !!this.color());

  /** Degree sign: one tone lower than the value, like the units of the radial and linear gauges. */
  protected readonly unitColor = computed(() => dimColor(this.color(), this.theme()));

  protected readonly animationMs = computed(() => gaugeTweenMs(this.anglePathConfig()?.sampleTime));

  // Display name signal (fallback to Heel)
  protected readonly displayName = computed(() => this.runtime.options()?.displayName || 'Heel');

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

    afterRenderEffect(() => fitSvgText(this.labelEl().nativeElement, this.displayName(), LABEL_MAX_WIDTH, LABEL_MAX_SIZE, LABEL_MIN_SIZE));
    this.placeValue();
    this.animate();
  }

  ngOnDestroy(): void {
    stopTween(this.container().nativeElement, TWEEN);
  }

  /**
   * Like the compass: the digits are centred and the degree sign follows them with no gap,
   * then the side label. The value shrinks if it all doesn't fit above the coarse track.
   */
  private placeValue(): void {
    const layout = new SvgValueLayout({ centerX: CX, maxWidth: VALUE_MAX_WIDTH, minSize: VALUE_MIN_SIZE, gap: 0 });
    afterRenderEffect(() => {
      const value = this.valueEl().nativeElement;
      const unit = this.unitEl().nativeElement;
      layout.place(value, unit, this.displayValue(), this.hasValue() ? `°${this.angleSide()}` : '', VALUE_SIZE);
      // The degree sign is drawn at the value's size: it shrinks with it.
      unit.style.fontSize = value.style.fontSize;
    });
  }

  private animate(): void {
    afterRenderEffect(() => {
      const target = this.angleDeg();
      const duration = this.animationMs();
      // No reading: the pointers are hidden where they were, and move from there when one returns.
      if (target == null) return;
      untracked(() => tweenTo(this.container().nativeElement, TWEEN, this.shown, target, duration, interpolateValue, a => this.render(a)));
    });
  }

  private render(angle: number): void {
    this.shown = angle;
    this.pointers().forEach((p, i) => p.nativeElement.setAttribute('transform', this.scales[i].pointer(angle)));
  }
}

import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, input, untracked, viewChild } from '@angular/core';
import { DIAL_CX, DIAL_CY, R_BEZEL, R_FACE, R_TICK, polar, ringArc, taper, ticks } from '../dial-geometry';
import { interpolateValue, stopTween, tweenTo } from '../../../core/utils/widget-tween.util';
import { SvgValueLayout, fitSvgText } from '../../../core/utils/widget-text.util';
import { formatTicks } from '../../../core/utils/data-scales.util';
import { zoneColorVar } from '../../../core/theme/theme-colors.util';
import { valueOnScale, zoneHighlights } from '../../../core/utils/zones-highlight.util';
import { type Reading, readingText } from '../../../core/widget/widget-reading';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';

export type DialGaugeMode = 'measuring' | 'capacity';
export type DialNeedleStyle = 'cursor' | 'floating' | 'pointer';
export type DialBarStart = 'left' | 'middle' | 'right';

interface IDialLabel { x: number; y: number; text: string; }
interface IDialZone { d: string; color: string; }

/** Dial-specific radii (shared ones live in dial-geometry.ts). */
const R_ZONE_OUTER = R_FACE - 2;
const R_BAR = 100;
const BAR_WIDTH = 8;
const R_BAR_IN = R_BAR - BAR_WIDTH / 2;
const R_BAR_OUT = R_BAR + BAR_WIDTH / 2;
const R_LABEL = 82;
/** With the bar hidden, numerals move out to sit just inside the tick ring. */
const R_LABEL_NO_BAR = 95;
const R_NEEDLE_BASE = 58;
const NEEDLE_HALF_WIDTH = 7;
const SWEEP_START = -135;
const SWEEP_END = 135;
/** Zone band width per unit of the zoneWidth setting. */
const ZONE_WIDTH_SCALE = 1.4;
/** Room for the title inside the numerals, and its font sizes (user units). */
const LABEL_MAX_WIDTH = 120;
const LABEL_MAX_SIZE = 18;
const LABEL_MIN_SIZE = 12;
/** Room for the value and its unit between the numerals, and the value's font sizes. */
const VALUE_MAX_WIDTH = 118;
const VALUE_SIZE = 52;
const VALUE_CAPACITY_SIZE = 60;
const VALUE_MIN_SIZE = 20;
const TWEEN = 'value';

/**
 * Presentational SVG dial gauge: bezel and face, tick ring with numerals,
 * zone bands on the outer edge, a value bar and/or needle, and a centred
 * label / value / unit.
 *
 * It takes the value, unit, zones, zone colour and stale mask from its `reading`, and keeps the value, its
 * number included, within `min` and `max`. The zone colour is the one of the true value.
 *
 * The value bar and needle are animated with widget-tween (d3-transition) and are
 * not bound in the template.
 *
 * @example
 * <svg-dial-gauge label="Volts" [reading]="volts()" [min]="10" [max]="16" [decimals]="1" />
 */
@Component({
  selector: 'svg-dial-gauge',
  templateUrl: './svg-dial-gauge.component.svg',
  styleUrl: './svg-dial-gauge.component.scss',
  hostDirectives: [{ directive: StaleReadingDirective, inputs: ['kipStale: reading'] }],
})
export class SvgDialGaugeComponent implements OnDestroy {
  public readonly label = input<string>('');
  /** What to show (`WidgetDataDirective.reading()`); with no number in it, the bar and the needle are hidden. */
  public readonly reading = input.required<Reading<unknown>>();
  /** Decimals of the number, and its fewest integer digits, filled with zeros. */
  public readonly decimals = input<number>(1);
  public readonly integers = input<number>(1);
  /** The number as text, only to write it otherwise than the scale: revs in full on a scale in thousands. */
  public readonly valueText = input<string>();
  public readonly min = input<number>(0);
  public readonly max = input<number>(100);
  /** Tick values from adjustLinearScaleAndMajorTicks: marks, half-length marks and printed numbers. */
  public readonly majorTicks = input<number[]>([]);
  public readonly minorTicks = input<number[]>([]);
  public readonly labelTicks = input<number[]>([]);
  /** Zone band width (the gauge zoneWidth setting). */
  public readonly zoneWidth = input<number>(5);
  /** Bar, needle and value colour, while the zone of the reading has none. */
  public readonly color = input<string>('var(--kip-contrast-color)');
  /** Ring around the face (dim shade of the widget colour, like the compass). */
  public readonly scaleColor = input<string>('var(--kip-contrast-dim-color)');
  public readonly mode = input<DialGaugeMode>('measuring');
  /**
   * Measuring only: 'right' runs the scale from max on the left to min on the right;
   * 'middle' keeps the scale left-to-right but grows the bar from the centre of the scale.
   */
  public readonly barStart = input<DialBarStart>('left');
  /** Capacity only: where the ring starts, in degrees from 6 o'clock, clockwise (scaleStart setting). */
  public readonly scaleStart = input<number>(180);
  public readonly showTicks = input<boolean>(true);
  public readonly showBar = input<boolean>(true);
  public readonly showNeedle = input<boolean>(false);
  public readonly needleStyle = input<DialNeedleStyle>('floating');
  public readonly animationMs = input<number>(0);

  protected readonly cx = DIAL_CX;
  protected readonly cy = DIAL_CY;
  protected readonly rBezel = R_BEZEL;
  protected readonly rFace = R_FACE;
  protected readonly centre = `translate(${DIAL_CX} ${DIAL_CY})`;

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private readonly labelEl = viewChild.required<ElementRef<SVGTextElement>>('labelEl');
  private readonly valueEl = viewChild<ElementRef<SVGTextElement>>('valueEl');
  private readonly unitEl = viewChild<ElementRef<SVGTextElement>>('unitEl');
  private readonly barEl = viewChild<ElementRef<SVGPathElement>>('bar');
  private readonly needleLine = viewChild<ElementRef<SVGLineElement>>('needleLine');
  private readonly needleShape = viewChild<ElementRef<SVGPolygonElement>>('needleShape');

  /** Value currently drawn; null while nothing is (no reading yet, or none). */
  private shown: number | null = null;

  /** The value within the scale; null when there is none to draw. */
  protected readonly shownValue = computed(() => valueOnScale(this.reading().value, this.min(), this.max()));
  protected readonly shownText = computed(() => this.valueText()
    ?? readingText(this.shownValue() ?? this.reading().value, this.decimals(), { integers: this.integers() }));
  protected readonly shownColor = computed(() => zoneColorVar(this.reading().state) ?? this.color());
  /** The zones apart from the value: they stay the same array from one value to the next. */
  private readonly readingZones = computed(() => this.reading().zones);

  protected readonly isCapacity = computed(() => this.mode() === 'capacity');
  protected readonly valueY = computed(() => this.isCapacity() ? DIAL_CY + 20 : DIAL_CY + 16);

  protected readonly trackPath = computed(() => this.isCapacity()
    ? ringArc(R_BAR_IN, R_BAR_OUT, 0, 360)
    : ringArc(R_BAR_IN, R_BAR_OUT, SWEEP_START, SWEEP_END, BAR_WIDTH / 2));

  protected readonly zones = computed<IDialZone[]>(() => {
    if (this.isCapacity()) return [];
    const width = Math.max(0, this.zoneWidth()) * ZONE_WIDTH_SCALE;
    return zoneHighlights(this.readingZones(), this.min(), this.max())
      .filter(h => h.to > h.from)
      .map(h => ({ d: ringArc(R_ZONE_OUTER - width, R_ZONE_OUTER, this.angleOf(h.from), this.angleOf(h.to)), color: h.color }));
  });

  protected readonly majorTickPath = computed(() => {
    if (this.isCapacity() || !this.showTicks()) return '';
    return ticks(R_TICK, 14, this.majorTicks().map(v => this.angleOf(v)));
  });

  protected readonly minorTickPath = computed(() => {
    if (this.isCapacity() || !this.showTicks()) return '';
    return ticks(R_TICK, 7, this.minorTicks().map(v => this.angleOf(v)));
  });

  protected readonly labels = computed<IDialLabel[]>(() => {
    if (this.isCapacity() || !this.showTicks()) return [];
    const radius = this.showBar() ? R_LABEL : R_LABEL_NO_BAR;
    const values = this.labelTicks();
    const texts = formatTicks(values);
    return values.map((v, i) => {
      const [x, y] = polar(radius, this.angleOf(v));
      return { x, y: y + 6, text: texts[i] };
    });
  });

  protected readonly ariaLabel = computed(() => `${this.label()} ${this.shownText()} ${this.reading().unit}`.trim());

  constructor() {
    afterRenderEffect(() => fitSvgText(this.labelEl().nativeElement, this.label(), LABEL_MAX_WIDTH, LABEL_MAX_SIZE, LABEL_MIN_SIZE));
    this.placeValue();
    this.animate();
  }

  ngOnDestroy(): void {
    stopTween(this.svg().nativeElement, TWEEN);
  }

  /** The value and its unit shrink if they don't fit between the numerals. */
  private placeValue(): void {
    const layout = new SvgValueLayout({ centerX: DIAL_CX, maxWidth: VALUE_MAX_WIDTH, minSize: VALUE_MIN_SIZE });
    afterRenderEffect(() => {
      const value = this.valueEl()?.nativeElement;
      const unit = this.unitEl()?.nativeElement;
      if (!value || !unit) return;
      layout.place(value, unit, this.shownText(), this.reading().unit, this.isCapacity() ? VALUE_CAPACITY_SIZE : VALUE_SIZE);
    });
  }

  private animate(): void {
    afterRenderEffect(() => {
      const target = this.shownValue();
      const duration = this.animationMs();
      // Anything that changes the shapes: draw them again.
      this.min(); this.max(); this.mode(); this.barStart(); this.scaleStart();
      this.showBar(); this.showNeedle(); this.needleStyle();
      untracked(() => {
        if (target == null) return this.clear();
        // Drawn again after no reading: show the needle (hidden by clear()) before it moves.
        if (this.shown === null) {
          this.needleLine()?.nativeElement.removeAttribute('visibility');
          this.needleShape()?.nativeElement.removeAttribute('visibility');
        }
        tweenTo(this.svg().nativeElement, TWEEN, this.shown, target, duration, interpolateValue, v => this.render(v));
      });
    });
  }

  /** No reading: no bar and no needle, and the next value is drawn at once rather than swept to. */
  private clear(): void {
    stopTween(this.svg().nativeElement, TWEEN);
    this.shown = null;
    this.barEl()?.nativeElement.setAttribute('d', '');
    this.needleLine()?.nativeElement.setAttribute('visibility', 'hidden');
    this.needleShape()?.nativeElement.setAttribute('visibility', 'hidden');
  }

  private render(v: number): void {
    this.shown = v;
    const bar = this.barEl()?.nativeElement;
    if (bar) {
      // The bar grows from min, or from the centre of the scale for 'middle'.
      const origin = !this.isCapacity() && this.barStart() === 'middle' ? (this.min() + this.max()) / 2 : this.min();
      const from = this.angleOf(origin);
      const to = this.angleOf(v);
      bar.setAttribute('d', Math.abs(to - from) < 0.5 ? ''
        : ringArc(R_BAR_IN, R_BAR_OUT, from, to, BAR_WIDTH / 2));
    }

    const a = this.angleOf(v);
    const line = this.needleLine()?.nativeElement;
    if (line) {
      // Cursor: a line across the bar, from the numerals out to just short of the tick ring.
      const [x1, y1] = polar(R_BAR - 22, a);
      const [x2, y2] = polar(R_TICK - 4, a);
      line.setAttribute('x1', x1.toFixed(2));
      line.setAttribute('y1', y1.toFixed(2));
      line.setAttribute('x2', x2.toFixed(2));
      line.setAttribute('y2', y2.toFixed(2));
    }
    const shape = this.needleShape()?.nativeElement;
    if (shape) {
      shape.setAttribute('points', this.needleStyle() === 'pointer'
        // Pointer: a triangle on the bezel, pointing in at the tick ring.
        ? taper(R_BEZEL - 2, 9, R_TICK + 2, a)
        // Needle: clear of the centre readout, reaching the outer end of the ticks.
        : taper(R_NEEDLE_BASE, NEEDLE_HALF_WIDTH, R_TICK, a));
    }
  }

  private angleOf(v: number): number {
    const lo = this.min();
    const hi = this.max();
    const f = hi === lo ? 0 : (Math.min(Math.max(v, lo), hi) - lo) / (hi - lo);
    if (this.isCapacity()) {
      const start = this.scaleStart() + 180;
      return start + 359.99 * f;
    }
    return this.barStart() === 'right'
      ? SWEEP_END - (SWEEP_END - SWEEP_START) * f
      : SWEEP_START + (SWEEP_END - SWEEP_START) * f;
  }
}

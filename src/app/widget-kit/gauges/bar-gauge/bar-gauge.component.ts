import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, input, untracked, viewChild } from '@angular/core';
import { formatTicks } from '../../../core/utils/data-scales.util';
import { interpolateValue, stopTween, tweenTo } from '../../../core/utils/widget-tween.util';
import { fontsVersion, unitWidthEm } from '../../../core/utils/widget-text.util';
import { zoneColorVar } from '../../../core/theme/theme-colors.util';
import { valueOnScale, zoneHighlights } from '../../../core/utils/zones-highlight.util';
import { type Reading, readingText } from '../../../core/widget/widget-reading';
import { StaleReadingDirective } from '../../stale/stale-reading.directive';

export type BarGaugeOrientation = 'horizontal' | 'vertical';

interface IBarSegment { start: number; size: number; color: string; }
interface IBarTick { pos: number; text: string; }
interface IBarMark { pos: number; minor: boolean; }

/** Width of a Roboto tabular digit, in em. */
const DIGIT_WIDTH_EM = 0.56;
/** Zone strip thickness in px per unit of the zoneWidth setting (5 -> 4px). */
const ZONE_WIDTH_SCALE = 0.8;
const TWEEN = 'value';

/**
 * Presentational bar gauge: large value and unit (the widget shows its title with
 * widget-layout), then a rounded bar with a thin zone strip and optional scale labels. Horizontal or vertical.
 *
 * It takes the value, unit, zones, zone colour and stale mask from its `reading`, and keeps the value, its
 * number included, within `min` and `max`. The zone colour is the one of the true value.
 *
 * Positions are percentages of the scale, so the bar scales with the tile;
 * text sizes use container query units.
 *
 * The bar and marker move with transforms written by widget-tween (no layout
 * or repaint per frame); they are not bound in the template.
 *
 * @example
 * <bar-gauge [reading]="level()" [min]="0" [max]="100" [decimals]="0" />
 */
@Component({
  selector: 'bar-gauge',
  templateUrl: './bar-gauge.component.html',
  styleUrl: './bar-gauge.component.scss',
  hostDirectives: [{ directive: StaleReadingDirective, inputs: ['kipStale: reading'] }],
})
export class BarGaugeComponent implements OnDestroy {
  /** What to show (`WidgetDataDirective.reading()`); with no number in it, the bar is empty and the marker hidden. */
  public readonly reading = input.required<Reading<unknown>>();
  /** Decimals of the number, and its fewest integer digits, filled with zeros. */
  public readonly decimals = input<number>(1);
  public readonly integers = input<number>(1);
  /** The unit symbol, only to show another one than the reading's. */
  public readonly unit = input<string>();
  public readonly min = input<number>(0);
  public readonly max = input<number>(100);
  /** Tick values from adjustLinearScaleAndMajorTicks: marks, half-length marks and printed numbers. */
  public readonly majorTicks = input<number[]>([]);
  public readonly minorTicks = input<number[]>([]);
  public readonly labelTicks = input<number[]>([]);
  /** Zone strip thickness (the gauge zoneWidth setting). */
  public readonly zoneWidth = input<number>(5);
  /** Fill, marker and value colour, while the zone of the reading has none. */
  public readonly color = input<string>('var(--kip-contrast-color)');
  public readonly orientation = input<BarGaugeOrientation>('horizontal');
  public readonly showTicks = input<boolean>(false);
  /** Marker mode: draw a pointer at the value instead of filling the bar. */
  public readonly showNeedle = input<boolean>(false);
  public readonly animationMs = input<number>(0);

  private readonly tile = viewChild.required<ElementRef<HTMLElement>>('tile');
  private readonly fill = viewChild<ElementRef<HTMLElement>>('fill');
  private readonly markerLayer = viewChild<ElementRef<HTMLElement>>('markerLayer');

  /** Value position currently drawn, 0-100. */
  private shown: number | null = null;

  /** The value within the scale; `null` when there is none to draw: no reading, or one that is a text. */
  protected readonly shownValue = computed(() => valueOnScale(this.reading().value, this.min(), this.max()));
  protected readonly shownText = computed(() =>
    readingText(this.shownValue() ?? this.reading().value, this.decimals(), { integers: this.integers() }));
  protected readonly shownUnit = computed(() => this.unit() ?? this.reading().unit);
  protected readonly shownColor = computed(() => zoneColorVar(this.reading().state) ?? this.color());
  /** The zones apart from the value: they stay the same array from one value to the next. */
  private readonly readingZones = computed(() => this.reading().zones);

  protected readonly isVertical = computed(() => this.orientation() === 'vertical');

  protected readonly zones = computed<IBarSegment[]>(() => zoneHighlights(this.readingZones(), this.min(), this.max())
    .filter(h => h.to > h.from)
    .map(h => {
      const start = this.toPercent(h.from);
      return { start, size: Math.max(0, this.toPercent(h.to) - start), color: h.color };
    }));

  protected readonly zoneSize = computed(() => `${Math.max(0, this.zoneWidth()) * ZONE_WIDTH_SCALE}px`);

  protected readonly ticks = computed<IBarTick[]>(() => {
    if (!this.showTicks()) return [];
    const values = this.labelTicks();
    const texts = formatTicks(values);
    return values.map((v, i) => ({ pos: this.toPercent(v), text: texts[i] }));
  });

  /** Tick marks, like the SVG dial gauge: full-length major marks and half-length minor marks. */
  protected readonly marks = computed<IBarMark[]>(() => {
    if (!this.showTicks()) return [];
    return [
      ...this.majorTicks().map(v => ({ pos: this.toPercent(v), minor: false })),
      ...this.minorTicks().map(v => ({ pos: this.toPercent(v), minor: true })),
    ];
  });

  /**
   * Reading width in digit widths (Roboto tabular digits), for the fit-to-width font size:
   * digits count 1, separators less, plus the unit symbol.
   */
  protected readonly readingChars = computed(() => {
    fontsVersion();
    const value = [...this.shownText()].reduce((n, ch) =>
      n + (/\d/.test(ch) ? 1 : /[.,]/.test(ch) ? 0.45 : ch === '-' ? 0.6 : 1.1), 0);
    const unit = unitWidthEm(this.shownUnit()) / DIGIT_WIDTH_EM;
    return Math.max(2.5, value + unit);
  });

  constructor() {
    this.animate();
  }

  ngOnDestroy(): void {
    stopTween(this.tile().nativeElement, TWEEN);
  }

  private animate(): void {
    afterRenderEffect(() => {
      const value = this.shownValue();
      const duration = this.animationMs();
      // Shapes swap with these: place them again.
      this.orientation();
      this.showNeedle();
      untracked(() => {
        if (value == null) return this.clear();
        // Drawn again after no reading: show the marker (hidden by clear()) before it moves.
        if (this.shown === null) {
          const layer = this.markerLayer()?.nativeElement;
          if (layer) layer.style.visibility = '';
        }
        tweenTo(this.tile().nativeElement, TWEEN, this.shown, this.toPercent(value), duration, interpolateValue, p => this.render(p));
      });
    });
  }

  /** No reading: an empty bar, no marker, and the next value is drawn at once rather than slid to. */
  private clear(): void {
    stopTween(this.tile().nativeElement, TWEEN);
    this.shown = null;
    const fill = this.fill()?.nativeElement;
    if (fill) fill.style.transform = this.isVertical() ? 'translateY(100%)' : 'translateX(-100%)';
    const layer = this.markerLayer()?.nativeElement;
    if (layer) layer.style.visibility = 'hidden';
  }

  /** Moves the fill or marker to p (0-100) with a transform. */
  private render(p: number): void {
    this.shown = p;
    const vertical = this.isVertical();
    const fill = this.fill()?.nativeElement;
    if (fill) {
      // The full-length fill slides out of the track's clip, keeping its rounded end.
      fill.style.transform = vertical ? `translateY(${(100 - p).toFixed(2)}%)` : `translateX(${(p - 100).toFixed(2)}%)`;
    }
    const layer = this.markerLayer()?.nativeElement;
    if (layer) {
      layer.style.transform = vertical ? `translateY(${(-p).toFixed(2)}%)` : `translateX(${p.toFixed(2)}%)`;
    }
  }

  private toPercent(v: number): number {
    const lo = this.min();
    const hi = this.max();
    if (hi === lo) return 0;
    return (Math.min(Math.max(v, lo), hi) - lo) / (hi - lo) * 100;
  }
}

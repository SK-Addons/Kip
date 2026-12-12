import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, input, untracked, viewChild } from '@angular/core';
import { IDataHighlight } from '../../core/interfaces/widgets-interface';
import { formatTick } from '../../core/utils/dataScales.util';
import { interpolateValue, stopTween, tweenValue } from '../../core/utils/widget-tween.util';

export type BarGaugeOrientation = 'horizontal' | 'vertical';

interface IBarSegment { start: number; size: number; color: string; }
interface IBarTick { pos: number; text: string; }
interface IBarMark { pos: number; minor: boolean; }

/** Zone strip thickness in px per unit of the highlightsWidth setting (5 -> 4px). */
const ZONE_WIDTH_SCALE = 0.8;
const TWEEN = 'value';

/**
 * Presentational bar gauge: optional label (widgets with a widget-title leave it
 * empty), large value and unit, then a rounded bar
 * with a thin zone strip and optional scale labels. Horizontal or vertical.
 * Positions are percentages of the scale, so the bar scales with the tile;
 * text sizes use container query units.
 *
 * The bar and marker move with transforms written by widget-tween (no layout
 * or repaint per frame); they are not bound in the template.
 */
@Component({
  selector: 'bar-gauge',
  templateUrl: './bar-gauge.component.html',
  styleUrl: './bar-gauge.component.scss',
})
export class BarGaugeComponent implements OnDestroy {
  /** Row label; empty hides it (the widget then shows its title with widget-title). */
  public readonly label = input<string>('');
  public readonly valueText = input<string>('--');
  public readonly unit = input<string>('');
  public readonly value = input<number>(0);
  public readonly min = input<number>(0);
  public readonly max = input<number>(100);
  /** Tick values from adjustLinearScaleAndMajorTicks: marks, half-length marks and printed numbers. */
  public readonly majorTicks = input<number[]>([]);
  public readonly minorTicks = input<number[]>([]);
  public readonly labelTicks = input<number[]>([]);
  public readonly highlights = input<IDataHighlight[]>([]);
  /** Zone strip thickness (the gauge highlightsWidth setting). */
  public readonly zoneWidth = input<number>(5);
  /** Fill / marker colour. */
  public readonly color = input<string>('var(--kip-contrast-color)');
  public readonly valueColor = input<string>('var(--kip-contrast-color)');
  public readonly labelColor = input<string>('var(--kip-contrast-dim-color)');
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

  protected readonly isVertical = computed(() => this.orientation() === 'vertical');

  protected readonly zones = computed<IBarSegment[]>(() => this.highlights()
    .filter(h => h.to > h.from)
    .map(h => {
      const start = this.toPercent(h.from);
      return { start, size: Math.max(0, this.toPercent(h.to) - start), color: h.color };
    }));

  protected readonly zoneSize = computed(() => `${Math.max(0, this.zoneWidth()) * ZONE_WIDTH_SCALE}px`);

  protected readonly ticks = computed<IBarTick[]>(() => {
    if (!this.showTicks()) return [];
    const span = Math.max(Math.abs(this.max()), Math.abs(this.min()));
    return this.labelTicks().map(v => ({ pos: this.toPercent(v), text: formatTick(v, span) }));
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
   * digits count 1, separators less, the unit (drawn at 0.36em) about 0.4 a character plus the gap.
   */
  protected readonly readingChars = computed(() => {
    const value = [...this.valueText()].reduce((n, ch) =>
      n + (/\d/.test(ch) ? 1 : /[.,]/.test(ch) ? 0.45 : ch === '-' ? 0.6 : 1.1), 0);
    const unit = this.unit() ? this.unit().length * 0.4 + 0.3 : 0;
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
      const target = this.toPercent(this.value());
      const duration = this.animationMs();
      // Shapes swap with these: place them again.
      this.orientation();
      this.showNeedle();
      untracked(() => {
        const from = this.shown;
        const animate = from != null && from !== target;
        tweenValue(this.tile().nativeElement, TWEEN, animate ? interpolateValue(from, target) : () => target,
          animate ? duration : 0, p => this.render(p));
      });
    });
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

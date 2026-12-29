import { zoneColorVar } from '../../core/theme/theme-colors.util';
import { zoneHighlights } from '../../core/utils/zones-highlight.util';
import type { Reading } from '../../core/widget/widget-reading';

/** A zone band on a bar or arc, in percent of its length. */
export interface ElectricalBand {
  left: number;
  width: number;
  color: string;
}

/** An id or mode as a label: 'shorePower' -> 'Shore Power', 'gen_set' -> 'Gen set'. */
export function titleCase(text: string): string {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** The sum of numbers; 0 for none. */
export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** The value when it is a finite number above zero, else null (for ratings and limits). */
export function positiveOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * A bar's scale without a rating: the highest reading seen plus 10%, rounded up to `step`, at least
 * `step`. Pass the highest value seen so far (never lowered), so the scale never shrinks.
 */
export function autoScale(seen: number, step: number): number {
  return Math.max(step, Math.ceil((seen * 1.1) / step) * step);
}

/**
 * A rating (a bar's full scale), with one order for every electrical bar: the display range Signal K gives the
 * reading, else the rating set in the widget options.
 *
 * @param reading The reading the bar shows.
 * @param widgetOption The rating of the options, if the widget has one.
 * @returns The rating; null when neither is set.
 */
export function ratingOf({ range }: Reading, widgetOption?: unknown): number | null {
  return positiveOrNull(range?.max) ?? positiveOrNull(widgetOption);
}

/**
 * The zones of a reading as bands on a bar or arc from 0 to `max`.
 *
 * @param reading The reading the bar shows.
 * @param max The end of the bar, in the reading's unit.
 * @returns The bands, in percent of its length.
 */
export function zoneBands({ zones }: Reading, max: number): ElectricalBand[] {
  return zoneHighlights(zones, 0, max)
    .map(({ from, to, color }) => ({ left: from / max * 100, width: (to - from) / max * 100, color }));
}

/** How `<level-bar>` and `<arc-gauge>` draw a reading. */
export interface BarFill {
  /** How full it is, from 0 to 100. */
  pct: number;
  /** The colour of its zone, else the widget's. */
  color: string;
  bands: ElectricalBand[];
}

/**
 * A reading on a bar or arc from 0 to `max`.
 *
 * @param reading The reading; without a value, the bar is empty.
 * @param max The end of the bar, in the reading's unit.
 * @returns The inputs of `<level-bar>` and `<arc-gauge>`.
 * @example barFill(current, ratingOf(current) ?? autoScale(highest, 5))
 */
export function barFill(reading: Reading<number>, max: number): BarFill {
  return {
    pct: clamp01((reading.value ?? 0) / max) * 100,
    color: zoneColorVar(reading.state) ?? 'var(--value-color)',
    bands: zoneBands(reading, max)
  };
}

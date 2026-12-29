import type { UnitsService } from '../../core/data/units.service';

/** A zone band on a bar or arc, in percent of its length. */
export interface ElectricalBand {
  left: number;
  width: number;
  color: string;
}

/**
 * A temperature already converted to the user's display unit (KIP's Temperature default), with
 * that unit's symbol: '21.5 °C', '70 °F', '294.6 K'. Empty when there is no reading.
 */
export function formatTemperature(units: UnitsService, value: number | null | undefined, decimals: number): string {
  if (value == null || !Number.isFinite(value)) return '';
  return `${value.toFixed(decimals)} ${units.getSymbol(units.getDefaults().Temperature)}`;
}

/** An id or mode as a label: 'shorePower' -> 'Shore Power', 'gen_set' -> 'Gen set'. */
export function titleCase(text: string): string {
  return text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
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
 * A rating (a bar's full scale) with one precedence for every electrical bar: the display range set
 * in Signal K on the reading's path first, else the rating set in the widget options; null when
 * neither is set.
 */
export function ratingOf(signalKUpper: number | null, widgetOption: unknown): number | null {
  return signalKUpper ?? positiveOrNull(widgetOption);
}

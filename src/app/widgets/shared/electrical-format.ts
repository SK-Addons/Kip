import type { ITheme } from '../../core/services/app-service';
import type { UnitsService } from '../../core/services/units.service';
import { dimColor } from '../../core/utils/themeColors.utils';
import type { IControlColors } from './control-colors';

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

/**
 * Colour of a reading's unit, one tone below the reading: the widget palette's dim shade while
 * the reading is in the widget colour, else the dim shade of its zone colour.
 */
export function unitColor(color: string, widget: IControlColors, theme: ITheme | null): string {
  return color === widget.color ? widget.dim : dimColor(color, theme);
}

/** One number formatter per number of decimals, in the user's locale. */
const numberFormats = new Map<number, Intl.NumberFormat>();

/** A number in the user's locale with exactly `decimals` decimals: '1,234.5'. */
export function formatNumber(value: number, decimals: number): string {
  let format = numberFormats.get(decimals);
  if (!format) {
    format = new Intl.NumberFormat(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    numberFormats.set(decimals, format);
  }
  return format.format(value);
}

/** Power as [text, unit]: "3.24" kW from 1 kW up, whole watts below; '--' and `nullUnit` without a reading. */
export function formatPower(watts: number | null, nullUnit: 'W' | 'kW' = 'W'): [string, string] {
  if (watts == null) return ['--', nullUnit];
  return Math.abs(watts) >= 1000 ? [formatNumber(watts / 1000, 2), 'kW'] : [formatNumber(watts, 0), 'W'];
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

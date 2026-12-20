import type { Clipboard } from '@angular/cdk/clipboard';
import type { UnitsService } from '../../../core/services/units.service';
import type { ToastService } from '../../../core/services/toast.service';
import { valueText } from './data-inspector.model';

// Built once: a NumberFormat with options is not cached by the browser.
const SMALL_NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const symbols = new Map<string, string>();

/**
 * A path value as the inspector shows it: a number in the display unit chosen, with its symbol;
 * anything else as short text.
 *
 * @param value The value, in the path's SI unit.
 * @param type KIP's type for the path.
 * @param unit The display unit (a KIP unit measure), or null to show the value as is.
 * @param units KIP's unit conversions.
 * @param siUnits The path's Signal K units, written after a number that is not converted.
 * @example formatInspectorValue(3.29, 'number', 'knots', units) // "6.4 kn"
 */
export function formatInspectorValue(value: unknown, type: string, unit: string | null, units: UnitsService, siUnits?: string): string {
  if (type !== 'number' || typeof value !== 'number') return valueText(value);
  const text = formatInspectorNumber(value, unit, units);
  return !unit && siUnits ? `${text} ${siUnits}` : text;
}

/**
 * A number in the display unit chosen, with its symbol.
 *
 * @param value The value, in the path's SI unit.
 * @param unit The display unit, or null to show the value as is.
 * @param units KIP's unit conversions.
 * @param withSymbol Writes the unit's symbol after the number.
 */
export function formatInspectorNumber(value: number, unit: string | null, units: UnitsService, withSymbol = true): string {
  const converted = unit ? units.convertToUnit(unit, value) ?? value : value;
  const symbol = unit && withSymbol ? symbolOf(unit, units) : '';
  const text = (Math.abs(converted) < 10 ? SMALL_NUMBER : NUMBER).format(converted);
  return symbol ? `${text} ${symbol}` : text;
}

/** A unit's symbol, looked up once per unit. */
function symbolOf(unit: string, units: UnitsService): string {
  let symbol = symbols.get(unit);
  if (symbol === undefined) {
    symbol = units.getSymbol(unit);
    symbols.set(unit, symbol);
  }
  return symbol;
}

/**
 * Copies a path to the clipboard and says so in a toast.
 *
 * @param path The full path.
 * @example copyPathToClipboard(entry.path, this.clipboard, this.toast)
 */
export function copyPathToClipboard(path: string, clipboard: Clipboard, toast: ToastService): void {
  if (clipboard.copy(path)) toast.show('Path copied to clipboard', 1000, true, 'confirmation');
  else toast.show('Copy to clipboard failed', 1500, false, 'problem');
}

/** The text with a capital first letter. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

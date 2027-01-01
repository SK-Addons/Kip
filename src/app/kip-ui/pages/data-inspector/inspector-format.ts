import type { Clipboard } from '@angular/cdk/clipboard';
import type { UnitsService } from '../../../core/data/units.service';
import { convertedOr } from '../../../core/data/inverse-units';
import type { ToastService } from '../../../core/ui/toast.service';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { valueText } from './data-inspector.model';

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
  const parts = inspectorValueParts(value, type, unit, units, siUnits);
  return parts.symbol ? `${parts.text} ${parts.symbol}` : parts.text;
}

/**
 * The same value with its symbol apart, for a place that shows them in two styles.
 *
 * @returns The text, and the symbol; empty for a value without one.
 * @example inspectorValueParts(3.29, 'number', 'knots', units) // { text: '6.4', symbol: 'kn' }
 */
export function inspectorValueParts(value: unknown, type: string, unit: string | null, units: UnitsService, siUnits?: string): { text: string; symbol: string } {
  if (type !== 'number' || typeof value !== 'number') return { text: valueText(value), symbol: '' };
  const parts = numberParts(value, unit, units);
  return unit ? parts : { ...parts, symbol: siUnits ?? '' };
}

/**
 * A number in the display unit chosen, with its symbol.
 *
 * @param value The value, in the path's SI unit.
 * @param unit The display unit, or null to show the value as is.
 * @param units KIP's unit conversions.
 */
export function formatInspectorNumber(value: number, unit: string | null, units: UnitsService): string {
  return formatInspectorValue(value, 'number', unit, units);
}

function numberParts(value: number, unit: string | null, units: UnitsService): { text: string; symbol: string } {
  const converted = unit ? convertedOr(units.convertToUnit(unit, value), unit, value) : value;
  if (converted === null) return { text: '--', symbol: unit ? symbolOf(unit, units) : '' };
  // Some units write a text, whatever the type says: a duration, a latitude.
  if (typeof converted !== 'number') return { text: String(converted), symbol: '' };
  return { text: formatNumber(converted, Math.abs(converted) < 10 ? 3 : 2, { trim: true }), symbol: unit ? symbolOf(unit, units) : '' };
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
  if (clipboard.copy(path)) toast.copied('Path copied.');
  else toast.error('The path could not be copied.');
}

/** The text with a capital first letter. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

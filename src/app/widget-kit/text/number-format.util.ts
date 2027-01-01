/** How `formatNumber()` writes a number, beside its decimals. */
export interface NumberFormatOptions {
  /** Fewest integer digits, filled with zeros (`007`). */
  integers?: number;
  /** A plus sign before a number above zero. */
  signed?: boolean;
  /** Leaves out the zeros that end the decimals: `12.5`, `12`. */
  trim?: boolean;
}

/** One formatter per way to write a number: making one is slow. */
const formats = new Map<string, Intl.NumberFormat>();

/**
 * A number as the language of the browser writes it: `1,234.5` in English, `1 234,5` in French. Always with the
 * digits 0 to 9: the widths of texts are measured by them. Not for a coordinate, which keeps its point.
 *
 * @param value The number.
 * @param decimals Its decimals, all shown unless `trim`.
 * @param options Fewest integer digits, plus sign, no ending zeros.
 * @returns The text, never a negative zero.
 * @example formatNumber(18.4, 1, { signed: true }) // '+18.4'
 */
export function formatNumber(value: number, decimals: number, { integers = 1, signed = false, trim = false }: NumberFormatOptions = {}): string {
  const key = `${decimals}|${integers}|${signed}|${trim}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(undefined, {
      numberingSystem: 'latn', minimumFractionDigits: trim ? 0 : decimals, maximumFractionDigits: decimals, minimumIntegerDigits: Math.max(1, integers),
      // No separator among the filling zeros.
      useGrouping: integers <= 3, signDisplay: signed ? 'exceptZero' : 'auto'
    });
    formats.set(key, format);
  }
  return format.format(Number(value.toFixed(decimals)) || 0);
}

/**
 * A power as its text and unit: in kilowatts from 1000 W up, else in whole watts.
 *
 * @param watts The power; null for none.
 * @param nullUnit The unit beside `--` when there is none.
 * @returns The text and the unit.
 * @example formatPower(3240) // ['3.24', 'kW']
 */
export function formatPower(watts: number | null, nullUnit: 'W' | 'kW' = 'W'): [string, string] {
  if (watts == null) return ['--', nullUnit];
  return Math.round(Math.abs(watts)) >= 1000 ? [formatNumber(watts / 1000, 2), 'kW'] : [formatNumber(watts, 0), 'W'];
}

/**
 * A number and the symbol of its unit, as one text: a space between them, but before a degree or a percent sign.
 *
 * @param text The number, as `formatNumber()` writes it.
 * @param symbol The symbol; empty for none.
 * @returns The text.
 * @example withSymbol('12.5', 'kn') // '12.5 kn'
 */
export function withSymbol(text: string, symbol: string): string {
  return ['', '°', '%'].includes(symbol) ? text + symbol : `${text} ${symbol}`;
}

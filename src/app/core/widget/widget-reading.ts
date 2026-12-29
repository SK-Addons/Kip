import { FRESH_STALENESS, type IPathStaleness } from '../data/data.service';
import type { ISkZone, TState } from '../interfaces/signalk-interfaces';
import { formatFixed } from '../utils/number-format.util';

/**
 * The data of a path now, ready to show. Get one with `WidgetDataDirective.reading()`.
 *
 * @typeParam T The type of the value. A number is a text in some of the units the user can choose
 * (coordinates, `D HH:MM:SS`): `number` alone is for a path whose unit the code sets.
 */
export interface Reading<T = number | string> {
  /** The value, in the path's display unit; the last good one while stale; `null` when there is none. */
  readonly value: T | null;
  /** False until the path delivers for the first time, with or without a value. */
  readonly received: boolean;
  /** The symbol of the display unit (`kn`, `°C`); empty for a value that is not converted. */
  readonly unit: string;
  /** The zone state Signal K gives the value; `null` when the widget ignores zones, or before the first data. */
  readonly state: TState | null;
  /** The zones of the path, in the display unit; empty when the widget ignores zones. The same array until they change. */
  readonly zones: readonly ISkZone[];
  /** Whether Signal K declared the value stale: for `[kipStale]`. */
  readonly staleness: IPathStaleness;
}

/** No zones: always the same array, so what draws them does not draw again. */
export const NO_ZONES: readonly ISkZone[] = Object.freeze([]);

/** The reading of a path that delivered nothing yet, or that the user did not choose. */
export const NO_READING: Reading<never> = Object.freeze({
  value: null, received: false, unit: '', state: null, zones: NO_ZONES, staleness: FRESH_STALENESS
});

/** Whether two readings show the same thing. */
export function sameReading(a: Reading<unknown>, b: Reading<unknown>): boolean {
  return Object.is(a.value, b.value) && a.received === b.received && a.unit === b.unit
    && a.state === b.state && a.zones === b.zones
    && a.staleness.stale === b.staleness.stale && a.staleness.since?.getTime() === b.staleness.since?.getTime();
}

/**
 * Zones in a display unit. A zone with a bound the unit does not give as a number is left out: some
 * units are texts (coordinates, `D HH:MM:SS`), with no scale to draw a zone on.
 *
 * @param zones The path's zones, in its Signal K unit.
 * @param convert Converts one bound.
 * @returns New zones, in the same order.
 * @example zonesInUnit(meta.zones, bound => units.convertToUnit('kn', bound))
 */
export function zonesInUnit(zones: readonly ISkZone[], convert: (bound: number) => unknown): readonly ISkZone[] {
  const converted = zones.map(zone => ({
    ...zone,
    ...(zone.lower != null && { lower: convert(zone.lower) as number }),
    ...(zone.upper != null && { upper: convert(zone.upper) as number })
  }));
  return converted.filter(({ lower, upper }) => [lower, upper].every(bound => bound == null || Number.isFinite(bound)));
}

/**
 * The value of a reading as text.
 *
 * @param value The reading's value.
 * @param decimals Decimals of a number.
 * @param integers Fewest integer digits of a number, filled with zeros.
 * @returns The number formatted, a text as it is, `--` with no value.
 * @example readingText(12.34, 1) // '12.3'
 */
export function readingText(value: unknown, decimals: number, integers = 1): string {
  if (value == null) return '--';
  return typeof value === 'number' ? formatFixed(value, integers, decimals) : String(value);
}

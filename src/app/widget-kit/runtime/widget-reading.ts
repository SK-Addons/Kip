import { computed, type Signal } from '@angular/core';
import { FRESH_STALENESS, type IPathStaleness, type IPathUpdate } from '../../core/data/data.service';
import type { UnitsService } from '../../core/data/units.service';
import { scaleFor, zonesFor } from '../../core/data/inverse-units';
import type { ISkDisplayScale, ISkZone, TState } from '../../core/interfaces/signalk-interfaces';
import { mostSevereState } from './zone-state.util';
import { formatNumber, type NumberFormatOptions } from '../text/number-format.util';

/**
 * The data of a path now, ready to show. Get one with `WidgetDataDirective.reading()`.
 *
 * @typeParam T The type of the value. A number is a text in some of the units the user can choose
 * (coordinates, `D HH:MM:SS`): `number` alone is for a path whose unit the code sets.
 */
export interface Reading<T = number | string> {
  /** The value, in the path's display unit; the last good one while stale; `null` when there is none. */
  readonly value: T | null;
  /** False until the path sends something, be it an empty value; its metadata alone does not count. */
  readonly received: boolean;
  /** The symbol of the display unit (`kn`, `°C`); empty for a value that is not converted. */
  readonly unit: string;
  /** The zone state Signal K gives the value; `null` when the widget ignores zones, or before the first data. */
  readonly state: TState | null;
  /** The zones of the path, in the display unit; empty when the widget ignores zones. The same array until they change. */
  readonly zones: readonly ISkZone[];
  /** The scale Signal K gives the path to show it on, in the display unit; `null` for none. The same object until it changes. */
  readonly range: ReadingRange | null;
  /** The name Signal K gives the path (`displayName`); empty for none. */
  readonly displayName: string;
  /** Whether Signal K declared the value stale: for `[kipStale]`. */
  readonly staleness: IPathStaleness;
}

/** The ends of a scale. */
export interface ReadingRange {
  readonly min: number;
  readonly max: number;
}

/** No zones: always the same array, so what draws them does not draw again. */
export const NO_ZONES: readonly ISkZone[] = Object.freeze([]);

/** The reading of a path that delivered nothing yet, or that the user did not choose. */
export const NO_READING: Reading<never> = Object.freeze({
  value: null, received: false, unit: '', state: null, zones: NO_ZONES, range: null, displayName: '', staleness: FRESH_STALENESS
});

/** Whether two readings show the same thing. */
export function sameReading(a: Reading<unknown>, b: Reading<unknown>): boolean {
  return Object.is(a.value, b.value) && a.received === b.received && a.unit === b.unit
    && a.state === b.state && a.zones === b.zones && a.range === b.range && a.displayName === b.displayName
    && a.staleness.stale === b.staleness.stale && a.staleness.since?.getTime() === b.staleness.since?.getTime();
}

/**
 * The value to show for an update: the last good value while Signal K declares the path stale
 * (to show under the mask of `[kipStale]`), else the current value, `null` when the sensor has no reading.
 *
 * @param update The path update.
 * @returns The value, unchanged and in the update's unit.
 * @example const value = shownValue(update); // with [kipStale]="update.staleness" on its element
 */
export function shownValue(update: IPathUpdate): unknown {
  return update.staleness.stale ? update.staleness.lastValue : update.data.value;
}

/** Whether the path of an update sent something: false while Signal K only has its metadata. */
export function hasSent({ data, staleness }: IPathUpdate): boolean {
  return data.value !== undefined || staleness.stale;
}

/** What a reading is made of. */
export interface ReadingSource {
  /** The latest update of the path; null before the first. */
  latest: Signal<IPathUpdate | null>;
  /** The KIP unit key of the value, null for none. */
  unit: Signal<string | null>;
  /** Whether the widget ignores zones. */
  ignoreZones: Signal<boolean>;
  /** Makes the value to show from the one of the update (the last good one while stale), when it is not ready. */
  toValue?: (value: unknown) => unknown;
}

/**
 * The reading of a path, from its updates. For the services that give readings: a widget calls
 * `WidgetDataDirective.reading()` or `deviceReadings()`.
 *
 * @param source What it is made of.
 * @param units Gives the symbol of the unit, and converts the zones.
 * @returns A signal that changes only when the reading does.
 */
export function readingOf({ latest, unit, ignoreZones, toValue }: ReadingSource, units: UnitsService): Signal<Reading<unknown>> {
  const symbol = computed(() => units.getSymbol(unit()));
  const skZones = computed(() => latest()?.meta?.zones);
  // Apart from the value, so that they stay the same array from one value to the next.
  const zones = computed(() => {
    const list = ignoreZones() ? null : skZones();
    const to = unit();
    if (!list?.length) return NO_ZONES;
    return to ? zonesInUnit(zonesFor(list, to), bound => units.convertToUnit(to, bound)) : list;
  });
  const displayScale = computed(() => latest()?.meta?.displayScale);
  const range = computed(() => {
    const to = unit();
    return rangeInUnit(scaleFor(displayScale(), to), bound => (to ? units.convertToUnit(to, bound) : bound));
  });
  return computed<Reading<unknown>>(() => {
    const update = latest();
    if (!update) return { ...NO_READING, unit: symbol() };
    const { staleness, state } = update;
    const shown = shownValue(update);
    const value = toValue ? toValue(shown) : shown;
    return {
      // A text on a path of numbers converts to NaN: no value, not a 0.
      value: Number.isNaN(value) ? null : value ?? null,
      received: hasSent(update),
      unit: symbol(),
      state: ignoreZones() ? null : state,
      zones: zones(),
      range: range(),
      displayName: update.meta?.displayName?.trim() ?? '',
      staleness
    };
  }, { equal: sameReading });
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
 * A display scale in a display unit. Without a lower end, it starts at 0 in that unit.
 *
 * @param scale The path's `displayScale`, in its Signal K unit.
 * @param convert Converts one end.
 * @returns The two ends; null without an upper end, or when they are not the numbers of a scale.
 */
export function rangeInUnit(scale: ISkDisplayScale | undefined, convert: (bound: number) => unknown): ReadingRange | null {
  if (scale?.upper == null) return null;
  const min = scale.lower == null ? 0 : convert(scale.lower);
  const max = convert(scale.upper);
  return typeof min === 'number' && typeof max === 'number' && max > min ? { min, max } : null;
}

/**
 * The value of a reading as text.
 *
 * @param value The reading's value.
 * @param decimals Decimals of a number.
 * @param options Fewest integer digits, plus sign.
 * @returns The number as the language of the browser writes it, a text as it is, `--` with no value.
 * @example readingText(12.34, 1) // '12.3'
 */
export function readingText(value: unknown, decimals: number, options?: NumberFormatOptions): string {
  if (value == null) return '--';
  return typeof value === 'number' ? formatNumber(value, decimals, options) : String(value);
}

/**
 * A reading worked out from others: a power from a voltage and a current. It is as stale and as severe as the
 * worst of them, and has no value while one of them has none.
 *
 * @param readings The readings it comes from.
 * @param compute Gives the value from theirs, in the same order.
 * @param unit The symbol of its unit.
 * @returns A new reading, without zones, scale nor name.
 * @example combine([c.voltage, c.current], (volts, amps) => volts * amps, 'W')
 */
export function combine<V extends readonly unknown[], T>(
  readings: readonly [...{ [K in keyof V]: Reading<V[K]> }], compute: (...values: V) => T, unit = ''
): Reading<T> {
  const all = readings as readonly Reading<unknown>[];
  const values = all.map(reading => reading.value);
  return {
    value: values.some(value => value === null) ? null : compute(...(values as unknown as V)),
    received: all.some(reading => reading.received),
    unit,
    state: mostSevereState(all.map(reading => reading.state)),
    zones: NO_ZONES,
    range: null,
    displayName: '',
    staleness: all.find(reading => reading.staleness.stale)?.staleness ?? FRESH_STALENESS
  };
}

/**
 * The value of a reading while it is live. For what must not show an old value, not even under a mask: a marker
 * among live ones on a steering dial.
 *
 * @param reading The reading.
 * @returns Its value; `null` when it is stale or has none.
 * @example const marker = computed(() => liveValue(this.bearing()));
 */
export function liveValue<T>(reading: Reading<T>): T | null {
  return reading.staleness.stale ? null : reading.value;
}

/**
 * Of several readings of the same thing, the first that has a live value, else the first that has one. For a
 * value a device sends that can also be worked out: a stale one does not hide the live one.
 *
 * @param readings The readings, the preferred first.
 * @returns One of them; the first when none has a value.
 * @example firstLive(c.power, combine([c.voltage, c.current], (volts, amps) => volts * amps, 'W'))
 */
export function firstLive<T>(...readings: [Reading<T>, ...Reading<T>[]]): Reading<T> {
  const withValue = readings.filter(reading => reading.value !== null);
  return withValue.find(reading => !reading.staleness.stale) ?? withValue[0] ?? readings[0];
}

/**
 * Whether a reading still says something beside others: not when it is stale and one of them is live. For a state
 * that hides them: an old `off` does not hide a power that comes in now.
 *
 * @param reading The reading that says it.
 * @param others The readings it would hide.
 * @returns True for a live reading, or when none of the others has a live value.
 * @example const off = mode.value === 'off' && holdsFor(mode, [power, voltage]);
 */
export function holdsFor(reading: Reading<unknown>, others: readonly Reading<unknown>[]): boolean {
  return !reading.staleness.stale || !others.some(({ value, staleness }) => value !== null && !staleness.stale);
}

/**
 * The zero of a device that is off, in place of a reading: without a zone, and stale when what says it is off is.
 *
 * @param reading The reading it replaces.
 * @param cause The reading that says the device is off.
 * @returns A new reading, in the same unit.
 * @example off ? offZero(power, mode) : power
 */
export function offZero(reading: Reading<number>, cause: Reading<unknown>): Reading<number> {
  return { ...reading, value: 0, received: true, state: null, staleness: reading.staleness.stale ? reading.staleness : cause.staleness };
}

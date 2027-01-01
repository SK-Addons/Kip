import type { ISkDisplayScale, ISkZone } from '../interfaces/signalk-interfaces';

const METERS_PER_NM = 1852;
const LITERS_PER_M3 = 1000;
const GALLONS_PER_M3 = 1 / 0.003785411784;
const JOULES_PER_KWH = 3_600_000;

/**
 * The units that turn the Signal K value over: a consumption (L/nm) where Signal K sends an economy (m/m3). The lower one is,
 * the higher the other. Each is its factor divided by the Signal K value.
 */
const INVERSE_UNITS: Readonly<Record<string, number>> = {
  'l/nm': METERS_PER_NM * LITERS_PER_M3,
  'g/nm': METERS_PER_NM * GALLONS_PER_M3,
  'l/100km': 100_000 * LITERS_PER_M3,
  'kWh/nm': METERS_PER_NM / JOULES_PER_KWH,
  'kWh/km': 1000 / JOULES_PER_KWH
};

/** The unit turns the Signal K value over: a zone or a scale needs its ends exchanged. */
export function isInverseUnit(unit: string | null | undefined): boolean {
  return unit != null && Object.hasOwn(INVERSE_UNITS, unit);
}

/**
 * Converts a Signal K value to an inverse unit, or a value in that unit back to Signal K's: the calculation is the same.
 *
 * @param unit An inverse unit.
 * @param value The value.
 * @returns The value turned over; null for 0 or less, as a stopped boat has no consumption per mile.
 * @example turnOver('l/nm', 3_704_000) // 0.5
 */
export function turnOver(unit: string, value: number): number | null {
  return Number.isFinite(value) && value > 0 ? INVERSE_UNITS[unit] / value : null;
}

/** Converts a number from one inverse unit to another, 0 included. */
export function betweenInverseUnits(from: string, to: string, value: number): number {
  return value * INVERSE_UNITS[to] / INVERSE_UNITS[from];
}

/** The converters of the inverse units, by unit. */
export const INVERSE_CONVERTERS: Record<string, (value: number) => number | null> = Object.fromEntries(
  Object.keys(INVERSE_UNITS).map(unit => [unit, (value: number) => turnOver(unit, value)])
);

/**
 * A converted value for a place that shows the Signal K value when there is no conversion. An inverse unit that has no
 * number for it gives null: the Signal K value would be read as a consumption.
 *
 * @param converted What `UnitsService.convertToUnit()` gave.
 * @param unit The unit asked.
 * @param value The Signal K value.
 * @example convertedOr(units.convertToUnit(unit, value), unit, value)
 */
export function convertedOr(converted: number | null, unit: string | null | undefined, value: number): number | null {
  return converted ?? (isInverseUnit(unit) ? null : value);
}

/**
 * The zones of a path, in its Signal K unit, with their ends in the order of the display unit: below 1 nm/L is above 1 L/nm.
 * Convert the bounds afterwards.
 *
 * @param zones The path's zones.
 * @param unit The display unit.
 * @returns The same zones, or new ones for an inverse unit: one that reaches 0 is open at the top.
 */
export function zonesFor(zones: readonly ISkZone[], unit: string | null | undefined): readonly ISkZone[] {
  if (!isInverseUnit(unit)) return zones;
  return zones.filter(({ upper }) => upper == null || upper > 0).map(({ lower, upper, ...zone }) => ({
    ...zone,
    ...(upper != null && { lower: upper }),
    ...(lower != null && lower > 0 && { upper: lower })
  }));
}

/**
 * The display scale of a path, in its Signal K unit, with its ends in the order of the display unit. Convert them afterwards.
 *
 * @param scale The path's scale.
 * @param unit The display unit.
 * @returns The same scale, or a new one for an inverse unit: one that starts at 0 has no upper end.
 */
export function scaleFor<T extends ISkDisplayScale | undefined>(scale: T, unit: string | null | undefined): T {
  if (!scale || !isInverseUnit(unit)) return scale;
  const { lower, upper } = scale;
  return { ...scale, lower: upper != null && upper > 0 ? upper : undefined, upper: lower != null && lower > 0 ? lower : undefined };
}

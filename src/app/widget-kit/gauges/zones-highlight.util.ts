import type { ISkZone, TState } from "../../core/interfaces/signalk-interfaces";
import { IDataHighlight } from "../../core/interfaces/widgets-interface";
import { zoneColorVar } from '../../core/theme/theme-colors.util';

/** The part of a scale that a zone covers. */
export interface ZoneOnScale {
  from: number;
  to: number;
  state: TState;
}

/**
 * The parts of a scale that zones cover, in the order of the scale. A missing bound reaches the end of the scale; a zone
 * out of the scale is left out, and so is one with a bound that is not a number.
 *
 * @param zones Zones in the unit of the scale, as `reading().zones` gives them.
 * @param lowerScale The start of the scale.
 * @param upperScale The end of the scale.
 * @returns A new list.
 * @example zonesOnScale(reading().zones, 0, 15)
 */
export function zonesOnScale(zones: readonly ISkZone[], lowerScale: number, upperScale: number): ZoneOnScale[] {
  const parts: ZoneOnScale[] = [];
  const sorted = [...zones].sort((a, b) => (a.lower ?? -Infinity) - (b.lower ?? -Infinity));
  for (const { state, ...zone } of sorted) {
    // Signal K can also send a missing bound as null.
    const lower = zone.lower ?? lowerScale;
    const upper = zone.upper ?? upperScale;
    if (!Number.isFinite(lower) || !Number.isFinite(upper)) continue;
    if (upper < lowerScale || lower > upperScale) continue;
    const from = Math.max(lower, lowerScale);
    parts.push({ from, to: Math.min(upper, upperScale), state });
    // The zones after one that passes the end of the scale are out of it.
    if (upper > upperScale) break;
  }
  return parts;
}

/**
 * The zones of a reading as the coloured parts of a gauge's scale.
 *
 * @param zones Zones in the unit of the scale, as `reading().zones` gives them.
 * @param lowerScale The start of the scale.
 * @param upperScale The end of the scale.
 * @returns A new list, in the order of the scale; a zone without a colour is transparent.
 * @example zoneHighlights(reading().zones, 0, 15)
 */
export function zoneHighlights(zones: readonly ISkZone[], lowerScale: number, upperScale: number): IDataHighlight[] {
  return zonesOnScale(zones, lowerScale, upperScale)
    .map(({ from, to, state }) => ({ from, to, color: zoneColorVar(state) ?? 'transparent' }));
}

/**
 * The value of a reading on a gauge: kept within the ends of its scale.
 *
 * @param value The reading's value.
 * @param lowerScale The start of the scale.
 * @param upperScale The end of the scale.
 * @returns The value to draw; null when there is none, or when it is a text.
 * @example valueOnScale(reading().value, 0, 15)
 */
export function valueOnScale(value: unknown, lowerScale: number, upperScale: number): number | null {
  return typeof value === 'number' ? Math.min(Math.max(value, lowerScale), upperScale) : null;
}

import type { ISkZone, TState } from "../interfaces/signalk-interfaces";
import { IDataHighlight } from "../interfaces/widgets-interface";
import { ITheme } from "../theme/theme.service";
import { resolveZoneAwareColor, zoneColorVar } from '../theme/theme-colors.util';
import { UnitsService } from "../data/units.service";

/**
 * Generates an array of highlight segments for a gauge, based on defined zones, theme colors,
 * and unit conversions. Each highlight represents a colored region on the gauge corresponding
 * to a zone state (e.g., nominal, alert, warn, alarm, emergency). Normal has no specific color
 * and is never displayed. It's the default state.
 *
 * Zones are sorted by their lower bound. Each zone is converted to the target unit, clamped to the
 * gauge's display range, and assigned a color from the theme based on its state. Zones that fall
 * completely outside the gauge range are skipped. If a zone extends beyond the upper scale, it is
 * truncated at the upper scale and no further zones are processed.
 *
 * @param {ISkZone[]} zones - Array of zone definitions, each with lower/upper bounds and a state.
 * @param {ITheme} theme - The current theme object, providing color values for each state.
 * @param {string} convertUnitTo - The unit to which zone bounds should be converted. Zones range definition are always in base units.
 * @param {UnitsService} unitsService - Service used to convert zone bounds to the target unit.
 * @param {number} lowerScale - The minimum value of the gauge's display range.
 * @param {number} upperScale - The maximum value of the gauge's display range.
 * @returns {IDataHighlight[]} Array of highlight objects, each with a from, to, and color property.
 *
 * @example
 * const highlights = getHighlights(
 *   zones,
 *   this.theme(),
 *   'V',
 *   this.unitsService,
 *   0,
 *   15
 * );
 * // highlights: [{from: 0, to: 5, color: '#00ff00'}, ...]
 */
export function getHighlights(zones: ISkZone[], theme: ITheme, convertUnitTo: string, unitsService: UnitsService, lowerScale: number, upperScale: number): IDataHighlight[] {
  const bound = (value: number | undefined) => (value == null ? undefined : unitsService.convertToUnit(convertUnitTo, value) ?? undefined);
  const converted = zones.map(zone => ({ ...zone, lower: bound(zone.lower), upper: bound(zone.upper) }));
  return zonesOnScale(converted, lowerScale, upperScale)
    .map(({ from, to, state }) => ({ from, to, color: resolveZoneAwareColor(state, 'rgba(0,0,0,0)', theme, false) }));
}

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

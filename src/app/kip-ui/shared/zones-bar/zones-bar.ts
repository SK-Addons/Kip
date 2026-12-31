import { severity, type ISkZone, type TState } from '../../../core/interfaces/signalk-interfaces';
import { zoneHighlights } from '../../../widget-kit/gauges/zones-highlight.util';
import type { ReadingRange } from '../../../widget-kit/runtime/widget-reading';
import { formatNumber } from '../../../widget-kit/text/number-format.util';

/** How much of the span of the limits is shown on each side of them, when Signal K gives no scale. */
const MARGIN = 0.5;

/** The bar of the zones, all its places in percent of its length. */
export interface IZonesBar {
  /** Where the value is; null without one. */
  at: number | null;
  bands: { left: number; width: number; color: string }[];
  /** The numbers under the bar: its two ends and the limits of the zones, but for those that would touch. */
  marks: { at: number; text: string; crossed: boolean }[];
}

/**
 * Places a value in its zones.
 *
 * @param value The value, in the unit to show; null for the zones alone.
 * @param zones The zones, in the same unit.
 * @param range The scale Signal K gives, in the same unit. Without one, the bar goes a little beyond the limits.
 * @param state The state Signal K gives the value: it says which of two zones holds a value on their limit.
 * @returns The bar; null when there is no limit to show.
 * @example zonesBar(11.6, [{ state: 'alarm', upper: 11.8 }], { min: 10, max: 15 }, 'alarm')
 */
export function zonesBar(value: number | null, zones: readonly ISkZone[], range: ReadingRange | null, state: TState | null): IZonesBar | null {
  const limits = [...new Set(zones.flatMap(({ lower, upper }) => [lower, upper]).filter(limit => limit != null))].sort((a, b) => a - b);
  if (!limits.length) return null;
  const { min, max } = range ?? scaleAround(limits);
  const placeOf = (number: number): number => Math.min(100, Math.max(0, (number - min) / (max - min) * 100));
  const crossed = value === null ? null : crossedLimit(value, zones, state);
  const candidates = [
    ...(crossed === null ? [] : [crossed]), min, max, ...limits.filter(limit => limit !== crossed)
  ].filter(number => number >= min && number <= max).map(number => ({ at: placeOf(number), text: formatLimit(number, max - min), crossed: number === crossed }));
  const marks: IZonesBar['marks'] = [];
  for (const mark of candidates) {
    if (marks.every(kept => isApart(kept, mark))) marks.push(mark);
  }
  return {
    at: value === null ? null : placeOf(value),
    bands: zoneHighlights(zones, min, max).map(({ from, to, color }) => ({ left: placeOf(from), width: placeOf(to) - placeOf(from), color })),
    marks
  };
}

function scaleAround(limits: readonly number[]): ReadingRange {
  const [first, last] = [limits[0], limits.at(-1)!];
  const margin = ((last - first) || Math.abs(first) || 1) * MARGIN;
  return { min: first - margin, max: last + margin };
}

/** The limit the value crossed to be in its zone: the one whose other side is the least severe, else the nearest. */
function crossedLimit(value: number, zones: readonly ISkZone[], state: TState | null): number | null {
  const holds = ({ lower, upper }: ISkZone, number: number): boolean => number >= (lower ?? -Infinity) && number <= (upper ?? Infinity);
  const zone = zones.find(candidate => candidate.state === state && holds(candidate, value));
  if (!zone || !severity(zone.state)) return null;
  const limits = [zone.lower, zone.upper].filter(limit => limit != null).map(limit => {
    const beyond = zones.find(other => other !== zone && holds(other, limit));
    return { limit, severity: severity(beyond?.state), distance: Math.abs(limit - value) };
  });
  return limits.sort((a, b) => a.severity - b.severity || a.distance - b.distance)[0]?.limit ?? null;
}

/** A limit as short as it can be on a scale of that length: 11.8, 35, 0.08. */
function formatLimit(limit: number, length: number): string {
  const decimals = [0, 1, 2, 3, 4, 5].find(count => Math.abs(limit - Number(limit.toFixed(count))) < length / 200) ?? 6;
  return formatNumber(limit, decimals);
}

/** Whether two numbers do not touch: the bar is 240px wide, and a character about 6px. */
function isApart(a: { at: number; text: string }, b: { at: number; text: string }): boolean {
  return Math.abs(a.at - b.at) * 2.4 > (a.text.length + b.text.length) * 3 + 4;
}

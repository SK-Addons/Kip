import { formatTicks } from '../../core/utils/data-scales.util';
import { polar, ringArc, rotate, ticks } from './dial-geometry';

/**
 * Proportions shared by the arc scales of the gauges (Pitch & Heel, Level), in viewBox units.
 * The band runs out from its radius; tick marks and numerals sit outside it, so nothing crosses it.
 * Draw the scale with the classes of `_arc-scale.scss`.
 */
export const ARC_SCALE = {
  /** Thickness of the band. */
  band: 22,
  /** Rounded ends of the band. */
  bandCorner: 5,
  /** Tick mark lengths, out from the band. */
  majorTick: 8,
  minorTick: 4,
  /** Numerals are centred this far out from the band. */
  labelGap: 17,
  /** The needle stops this far short of each edge of the band. */
  needleInset: 2,
  /** Half extent of a two-digit numeral's ink (`.numeral`: 12px bold), to cut a viewBox at the numerals' edges. */
  numeralHalfWidth: 7,
  numeralHalfHeight: 4.5,
} as const;

/** One arc scale to draw. Angles: degrees, 0 = 12 o'clock, increasing clockwise. */
export interface IArcScaleSpec {
  /** Centre of the arc. */
  cx: number;
  cy: number;
  /** Inner radius of the band. */
  radius: number;
  /** Values at the two ends of the scale, and their angles. */
  min: number;
  max: number;
  minAngle: number;
  maxAngle: number;
  /** A tick mark every minor step from min; every major step, a major one. */
  minorStep: number;
  majorStep: number;
  /** Values that get a numeral (shown without sign). */
  labels: readonly number[];
}

export interface IArcScaleLabel { x: number; y: number; text: string; }

export interface IArcScale {
  /** Places the band and the paths drawn with ringArc(): they are drawn around (0, 0). */
  centre: string;
  band: string;
  majorTicks: string;
  minorTicks: string;
  labels: IArcScaleLabel[];
  /** Needle across the band at 12 o'clock: turnNeedle() points it at a value. */
  needle: string;
  /** Angle of a value, held at the scale ends. */
  angle: (value: number) => number;
  /** Turns a needle drawn from `needle` to a value, about the arc centre. */
  turnNeedle: (needle: Element, value: number) => void;
}

/**
 * Builds an arc scale in the shared proportions: band, tick marks and numerals outside it,
 * and a needle across it.
 *
 * @param spec Where the arc is and what it shows.
 * @returns The paths and numeral positions, in viewBox units.
 * @example
 * const roll = buildArcScale({ cx: 150, cy: 150, radius: 102, min: -40, max: 40, minAngle: -40, maxAngle: 40,
 *   minorStep: 5, majorStep: 10, labels: [-40, -20, 20, 40] });
 */
export function buildArcScale(spec: IArcScaleSpec): IArcScale {
  const { cx, cy, radius, min, max, minAngle, maxAngle, minorStep, majorStep } = spec;
  const angle = (value: number) => {
    const v = Math.min(Math.max(value, min), max);
    return minAngle + (maxAngle - minAngle) * (v - min) / (max - min);
  };
  const outer = radius + ARC_SCALE.band;

  const steps = Math.round((max - min) / minorStep);
  const majorEvery = Math.round(majorStep / minorStep);
  const major: number[] = [];
  const minor: number[] = [];
  for (let i = 0; i <= steps; i++) {
    (i % majorEvery === 0 ? major : minor).push(angle(min + i * minorStep));
  }

  const texts = formatTicks(spec.labels.map(v => Math.abs(v)));
  const labels = spec.labels.map((v, i) => {
    const [x, y] = polar(outer + ARC_SCALE.labelGap, angle(v), cx, cy);
    return { x: round(x), y: round(y), text: texts[i] };
  });

  return {
    centre: `translate(${round(cx)} ${round(cy)})`,
    band: ringArc(radius, outer, minAngle, maxAngle, ARC_SCALE.bandCorner),
    // Out from the band: ticks() runs in from its radius.
    majorTicks: ticks(outer + ARC_SCALE.majorTick, ARC_SCALE.majorTick, major, cx, cy),
    minorTicks: ticks(outer + ARC_SCALE.minorTick, ARC_SCALE.minorTick, minor, cx, cy),
    labels,
    needle: `M${round(cx)} ${round(cy - radius - ARC_SCALE.needleInset)}L${round(cx)} ${round(cy - outer + ARC_SCALE.needleInset)}`,
    angle,
    turnNeedle: (needle, value) => rotate(needle, angle(value), cx, cy),
  };
}

/** Two decimals, without trailing zeros. */
function round(v: number): number {
  return Number(v.toFixed(2));
}

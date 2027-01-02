import { angleTurn, normalizeAngle } from '../../core/utils/angle.util';

/**
 * The angles of Racesteer. In degrees; an angle to the bow is positive to starboard. The true wind is on the side of
 * the tack: to starboard on starboard tack. The target is the angle to the true wind that gives the best VMG, upwind
 * (about 40) or downwind (about 150), the same on both tacks: its sign is not used, as it comes from another path
 * than the wind and can change side a moment later.
 */

/** Below this share of the target, a performance is at the lowest colour. */
const LOWEST_PERFORMANCE = 0.8;
/** This far from the target angle, the wind is at the lowest colour. */
const LARGEST_ANGLE_ERROR = 20;

/**
 * Where the bow goes to have the wind at the target angle, on each tack. On the target angle, the one of the present
 * tack is straight ahead.
 *
 * @param wind True wind: an angle to the bow, or a compass direction. The headings are then given the same way.
 * @param target Target angle to the true wind.
 * @returns The heading on port tack and the one on starboard tack, 0 to 360.
 * @example targetHeadings(42, 42) // on starboard tack: { port: 84, starboard: 0 }
 */
export function targetHeadings(wind: number, target: number): { port: number; starboard: number } {
  return { port: normalizeAngle(wind + Math.abs(target)), starboard: normalizeAngle(wind - Math.abs(target)) };
}

/**
 * How far to turn to be on the target angle of the other tack, or of the other gybe.
 *
 * @param wind True wind, as an angle to the bow.
 * @param target Target angle to the true wind.
 * @returns The turn, positive to starboard.
 * @example turnToOtherTack(42, 42) // 84
 * @example turnToOtherTack(150, 150) // -60: a gybe turns away from the wind
 */
export function turnToOtherTack(wind: number, target: number): number {
  const toBow = angleTurn(0, wind);
  const { port, starboard } = targetHeadings(toBow, target);
  return angleTurn(0, toBow < 0 ? starboard : port);
}

/** A bearing to the degree, 0 to 359. */
export function wholeBearing(bearing: number): number {
  return normalizeAngle(Math.round(bearing));
}

/**
 * How good a speed or a VMG is, for its colour: most of a race is between 80 and 100 % of the target.
 *
 * @param ratio The speed over its target.
 * @returns 0 at 80 % of the target or less, 1 at the target or more.
 */
export function performanceLevel(ratio: number): number {
  return clamp((ratio - LOWEST_PERFORMANCE) / (1 - LOWEST_PERFORMANCE));
}

/**
 * How near the wind is to the target angle, for its colour.
 *
 * @param error How far the wind is from the target angle, on either side (`performance.optimumWindAngle`).
 * @returns 1 on the target angle, 0 at 20 degrees from it or more.
 */
export function angleLevel(error: number): number {
  return clamp(1 - Math.abs(error) / LARGEST_ANGLE_ERROR);
}

function clamp(level: number): number {
  return Math.max(0, Math.min(1, level));
}

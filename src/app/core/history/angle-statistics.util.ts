/** How the values of a path are read: plain numbers, angles from 0 to 2π (a heading), or angles from -π to π (a wind angle). */
export type TAngleDomain = 'scalar' | 'direction' | 'signed';

const TWO_PI = 2 * Math.PI;

/**
 * Brings an angle into the range of its domain.
 *
 * @param rad An angle in radians.
 * @param domain `signed` gives [-π, π); any other gives [0, 2π).
 * @returns The same angle, in that range.
 * @example normalizeRadians(-Math.PI / 2, 'direction') // 3π/2
 */
export function normalizeRadians(rad: number, domain: TAngleDomain): number {
  return domain === 'signed' ? modulo(rad + Math.PI, TWO_PI) - Math.PI : modulo(rad, TWO_PI);
}

/**
 * The mean direction of angles: 350° and 10° give 0°, not 180°.
 *
 * @param angles Angles in radians.
 * @returns The mean, from -π to π; 0 without angles.
 * @example circularMean([0, Math.PI / 2]) // π/4
 */
export function circularMean(angles: readonly number[]): number {
  if (!angles.length) {
    return 0;
  }

  const sin = angles.reduce((sum, angle) => sum + Math.sin(angle), 0);
  const cos = angles.reduce((sum, angle) => sum + Math.cos(angle), 0);
  return Math.atan2(sin / angles.length, cos / angles.length);
}

/**
 * The two ends of the smallest arc that holds all the angles. Across north, `min` is the greater number.
 *
 * @param angles Angles in radians.
 * @returns The ends, from 0 to 2π, clockwise from `min` to `max`; both 0 without angles.
 * @example circularMinMax([toRad(350), toRad(10)]) // { min: toRad(350), max: toRad(10) }
 */
export function circularMinMax(angles: readonly number[]): { min: number; max: number } {
  if (!angles.length) {
    return { min: 0, max: 0 };
  }

  const degrees = angles.map(angle => ((angle * 180 / Math.PI) + 360) % 360).sort((left, right) => left - right);
  // The arc starts after the widest gap between two neighbours.
  let widestGap = 0;
  let start = 0;
  degrees.forEach((angle, index) => {
    const next = (index + 1) % degrees.length;
    const gap = (degrees[next] - angle + 360) % 360;
    if (gap > widestGap) {
      widestGap = gap;
      start = next;
    }
  });

  return {
    min: degrees[start] * Math.PI / 180,
    max: degrees[(start - 1 + degrees.length) % degrees.length] * Math.PI / 180
  };
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

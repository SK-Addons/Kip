/** Normalizes an angle in degrees to 0-360. */
export function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Signed shortest turn in degrees from one angle to another, -180 to 180 (350° -> 10° is +20), whatever turns they hold. */
export function angleTurn(from: number, to: number): number {
  return normalizeAngle(to - from + 180) - 180;
}

/** Interpolates two angles in degrees the short way round (350° -> 10° turns +20°). Results stay in 0-360. */
export function interpolateAngle(from: number, to: number): (t: number) => number {
  const delta = angleTurn(from, to);
  return t => normalizeAngle(from + delta * t);
}

/** Signal K names tell the two kinds of true wind apart: `direction...` is a compass direction, others are angles to the bow. */
export function isCompassDirection(path: string): boolean {
  return /direction/i.test(path);
}

/**
 * The true wind as an angle to the bow, where its marker is drawn.
 *
 * For a compass direction (`directionTrue`, `directionMagnetic`), it is what is left after the heading. Others,
 * such as `angleTrueWater` and `angleTrueGround`, already are angles to the bow: the heading has no part in
 * them (#1066, #1063).
 *
 * @param path Signal K path of the true wind.
 * @param value Value of the path, in degrees.
 * @param heading Heading of the boat, in degrees.
 * @returns The angle to the bow, in degrees.
 * @example
 * trueWindToBow('self.environment.wind.directionTrue', 135, 90); // 45
 */
export function trueWindToBow(path: string, value: number, heading: number): number {
  return isCompassDirection(path) ? normalizeAngle(value - heading) : value;
}

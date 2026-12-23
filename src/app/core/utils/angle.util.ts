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

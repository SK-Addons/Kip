import { normalizeAngle } from './angle.util';

/** A place on the Earth, in decimal degrees. What KIP received may lack one of the two. */
export interface GeoPosition {
  latitude?: number;
  longitude?: number;
}

const EARTH_RADIUS_M = 6_371_000;
const RADIANS = Math.PI / 180;

/** Whether a position has both its coordinates. */
export function isPosition(position: GeoPosition | null | undefined): position is Required<GeoPosition> {
  return Number.isFinite(position?.latitude) && Number.isFinite(position?.longitude);
}

/**
 * The true bearing from a place to another, along the great circle.
 *
 * @returns Degrees, from 0 to 360; null when a position is missing.
 * @example bearingBetween(ownPosition, target.position)
 */
export function bearingBetween(from: GeoPosition | null | undefined, to: GeoPosition | null | undefined): number | null {
  if (!isPosition(from) || !isPosition(to)) return null;
  const [phi1, phi2] = [from.latitude * RADIANS, to.latitude * RADIANS];
  const deltaLambda = (to.longitude - from.longitude) * RADIANS;
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return normalizeAngle(Math.atan2(y, x) / RADIANS);
}

/**
 * The distance between two places, along the great circle.
 *
 * @returns Metres; null when a position is missing.
 * @example distanceBetween(ownPosition, target.position)
 */
export function distanceBetween(from: GeoPosition | null | undefined, to: GeoPosition | null | undefined): number | null {
  if (!isPosition(from) || !isPosition(to)) return null;
  const [phi1, phi2] = [from.latitude * RADIANS, to.latitude * RADIANS];
  const sinPhi = Math.sin((phi2 - phi1) / 2);
  const sinLambda = Math.sin((to.longitude - from.longitude) * RADIANS / 2);
  const h = sinPhi * sinPhi + Math.cos(phi1) * Math.cos(phi2) * sinLambda * sinLambda;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

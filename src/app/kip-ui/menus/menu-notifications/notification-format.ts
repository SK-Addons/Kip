import type { Position } from '@signalk/server-api';
import type { UnitsService } from '../../../core/data/units.service';

const MINUTE_MS = 60_000;

/**
 * How long something lasts, in minutes, hours or days.
 *
 * @param elapsedMs The time, in ms.
 * @returns "< 1 min", "14 min", "2 h 05 min" or "8 d 3 h".
 * @example formatDuration(Date.now() - Date.parse(notification.since))
 */
export function formatDuration(elapsedMs: number): string {
  const minutes = Math.floor(Math.max(0, elapsedMs) / MINUTE_MS);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

/**
 * A position as it is said on the radio, its longitude in three digits.
 *
 * @param position The position; any app can send it, so it may be anything.
 * @param units KIP's units.
 * @returns The latitude and the longitude, null when it is no position.
 * @example formatPosition(position, units) // ["45° 27.90' N", "073° 30.12' W"]
 */
export function formatPosition(position: Partial<Position> | null | undefined, units: UnitsService): [string, string] | null {
  if (!Number.isFinite(position?.latitude) || !Number.isFinite(position?.longitude)) return null;
  const latitude = String(units.convertToUnit('latitudeMin', position!.latitude!));
  const longitude = String(units.convertToUnit('longitudeMin', position!.longitude!));
  const degrees = (text: string, digits: number): string => text.replace(/^\d+/, number => number.padStart(digits, '0'));
  return [degrees(latitude, 2), degrees(longitude, 3)];
}

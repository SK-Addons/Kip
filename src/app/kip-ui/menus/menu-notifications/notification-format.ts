import { formatDate } from '@angular/common';
import type { UnitsService } from '../../../core/data/units.service';
import { isPosition, type GeoPosition } from '../../../core/utils/geo.util';
import { formatNumber } from '../../../widget-kit/text/number-format.util';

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
export function formatPosition(position: GeoPosition | null | undefined, units: UnitsService): [string, string] | null {
  if (!isPosition(position)) return null;
  const latitude = String(units.convertToUnit('latitudeMin', position.latitude));
  const longitude = String(units.convertToUnit('longitudeMin', position.longitude));
  const degrees = (text: string, digits: number): string => text.replace(/^\d+/, number => number.padStart(digits, '0'));
  return [degrees(latitude, 2), degrees(longitude, 3)];
}

/**
 * A time, with its date when it is not today's.
 *
 * @param time The time, as Signal K sends it.
 * @param now The present time, in ms.
 * @param zone The boat's time, or UTC, as on the radio.
 * @returns "01:50", "Dec 29, 23:40" or "07:21 UTC".
 * @example formatTime(notification.since, Date.now())
 */
export function formatTime(time: string, now: number, zone: 'boat' | 'UTC' = 'boat'): string {
  const utc = zone === 'UTC' ? 'UTC' : undefined;
  const dayOf = (date: string | number): string => formatDate(date, 'yyyy-MM-dd', 'en-US', utc);
  const text = formatDate(time, dayOf(time) === dayOf(now) ? 'HH:mm' : 'MMM d, HH:mm', 'en-US', utc);
  return utc ? `${text} UTC` : text;
}

/**
 * A measured value of any kind, with the decimals its size needs: 0.34, 11.6, 1004.
 *
 * @param value The number, in the unit to show.
 * @example formatMeasure(11.62) // '11.6'
 */
export function formatMeasure(value: number): string {
  const size = Math.abs(value);
  return formatNumber(value, size < 1 ? 2 : size < 100 ? 1 : 0);
}

/**
 * A direction as it is said on the radio, in three digits.
 *
 * @param degrees The direction, in degrees.
 * @example formatDirection(48.2) // '048'
 */
export function formatDirection(degrees: number): string {
  return formatNumber(Math.round(degrees) % 360, 0, { integers: 3 });
}

/** A direction with its sign, "048°"; null for none. */
export function directionText(degrees: number | null): string | null {
  return degrees === null ? null : `${formatDirection(degrees)}°`;
}

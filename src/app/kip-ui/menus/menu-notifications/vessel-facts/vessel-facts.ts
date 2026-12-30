import type { AisTrack, OwnShipState } from '../../../../core/data/ais-processing.service';
import type { UnitsService } from '../../../../core/data/units.service';
import { formatMmsi } from '../../../../core/data/vessel-name';
import { ownPosition, vesselIdentity } from '../../../../core/notifications/emergency';
import { bearingBetween, distanceBetween } from '../../../../core/utils/geo.util';
import { titleCase } from '../../../../widget-kit/devices/electrical-format';
import type { IFact } from '../fact-table/fact-table.component';
import { directionText, formatDuration, formatMeasure } from '../notification-format';
import { present } from '../notification-facts';

/** What `navigation.state` says when it says nothing. */
const NO_STATE = ['default', 'not available'];

/** What there is of a list of values, on one line. */
function both(...parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(', ');
}

/**
 * What the AIS of another vessel sends, always in the same order, and a line only for what was received (NT-4).
 *
 * @param context The vessel's Signal K context.
 * @param target What the AIS received; undefined for nothing yet.
 * @param ownShip Our boat, for the bearing and the distance.
 * @param units KIP's units.
 * @param now The present time, in ms.
 * @example vesselFacts(context, target, ownShip, units, Date.now())
 */
export function vesselFacts(context: string, target: AisTrack | undefined, ownShip: OwnShipState, units: UnitsService, now: number): IFact[] {
  const vessel = target?.type === 'vessel' || target?.type === 'sar' ? target : undefined;
  const from = ownPosition(ownShip);
  const { name, callsign, mmsi, type, length } = vesselIdentity(context, target);
  const inUnit = (unit: string, value: number | null | undefined): number | null => value == null ? null : units.convertToUnit(unit, value);
  const measure = (value: number | null, symbol: string): string | null => value === null ? null : `${formatMeasure(value)} ${symbol}`;

  const course = directionText(inUnit('deg', vessel?.courseOverGroundTrue));
  const state = vessel?.navState;
  return present([
    { name: 'Bearing', value: both(directionText(bearingBetween(from, target?.position)), measure(inUnit('nm', distanceBetween(from, target?.position)), 'nm')) },
    { name: course ? 'Course' : 'Speed', value: both(course, measure(inUnit('knots', vessel?.speedOverGround), 'kn')) },
    { name: 'State', value: state && !NO_STATE.includes(state) && titleCase(state) },
    { name: 'Type', value: both(length !== null && `${Math.round(length)} m`, type) },
    { name: 'Call sign', value: callsign },
    // Without a name, it stands for it.
    { name: 'MMSI', value: !!name && mmsi && formatMmsi(mmsi) },
    { name: 'Received', value: target?.lastPositionAt !== undefined && `${formatAge(now - target.lastPositionAt)} ago` }
  ]);
}

/** An age, in seconds too: AIS positions come often. */
function formatAge(elapsedMs: number): string {
  const seconds = Math.max(0, Math.round(elapsedMs / 1000));
  return seconds < 60 ? `${seconds} s` : formatDuration(elapsedMs);
}

import type { AisTrack, OwnShipState } from '../data/ais-processing.service';
import { aisBeacon } from '../data/ais-beacon';
import { mmsiOf } from '../data/vessel-name';
import { angleTurn } from '../utils/angle.util';
import { bearingBetween, distanceBetween, isPosition, type GeoPosition } from '../utils/geo.util';
import { isOwn, type INotification } from './notifications.service';

/** The types of emergency Signal K defines, by the place they have under `notifications`, and how KIP names them. */
export const EMERGENCY_NAMES = {
  mob: 'Man overboard',
  fire: 'Fire',
  flooding: 'Flooding',
  sinking: 'Sinking',
  listing: 'Listing',
  grounding: 'Grounding',
  adrift: 'Adrift',
  collision: 'Collision',
  piracy: 'Piracy',
  abandon: 'Abandon ship'
} as const;

export type TEmergencyType = keyof typeof EMERGENCY_NAMES;

/** Who speaks: our boat, another vessel, or an AIS distress beacon, which says where it is itself. */
export type TEmergencySource = 'own' | 'vessel' | 'beacon';

/** What a vessel says of itself; null for what KIP does not have. */
export interface IVesselIdentity {
  name: string | null;
  callsign: string | null;
  mmsi: string | null;
  /** Its AIS ship type. */
  type: string | null;
  /** Its length, in metres. */
  length: number | null;
}

/** An emergency with what KIP works out for it (scenarios, section 3). Null for what it does not know. */
export interface IEmergency {
  item: INotification;
  /** Null when it is none of the types Signal K defines, or a SART or an EPIRB: its message says what it is. */
  type: TEmergencyType | null;
  source: TEmergencySource;
  /** The vessel that speaks, or the beacon. */
  vessel: IVesselIdentity;
  /** Where the vessel or the beacon is, or was when it was last heard; for a man overboard, where the vessel was at the call. */
  position: Required<GeoPosition> | null;
  /** The position is not a live one: it is the one of the call, or the vessel or the beacon went silent. */
  lastKnown: boolean;
  /**
   * When another vessel or a beacon gave its position, in ms since the epoch, silent or not: only KIP's plugin says that it is
   * silent, and it may be off. Null for our boat, and for the position of a call.
   */
  positionAt: number | null;
  /** The true bearing to the position, in degrees. As the next ones, for our boat only when somebody is overboard. */
  bearing: number | null;
  /** In metres. */
  distance: number | null;
  /** How much to turn to go there, in degrees: to port when it is negative. */
  turn: number | null;
  /** The time to get there at our present speed, in ms. */
  eta: number | null;
}

/** A speed under this one, in m/s, is no movement: half a knot. */
const STOPPED_UNDER = 0.5 * 1852 / 3600;

/** How far apart a position and a call may be, in ms, for the position to be the one of the call. */
export const CALL_TOLERANCE_MS = 60_000;

/** The numbers of nine digits in a context or a path: what an MMSI looks like. */
const MMSIS = /(?<=[.:])\d{9}(?=\.|$)/g;

/**
 * The type of an emergency, by its path: `notifications.mob`, or one under it. A SART or an EPIRB raised there is a vessel or
 * a raft in distress, not a man overboard.
 */
export function emergencyType(item: INotification): TEmergencyType | null {
  const type = item.path.split('.')[1];
  const beacon = beaconOf(item);
  if (type === 'mob' && beacon && aisBeacon(beacon) !== 'mob') return null;
  return Object.hasOwn(EMERGENCY_NAMES, type) ? type as TEmergencyType : null;
}

/**
 * The MMSI of the distress beacon an emergency is about. The beacon is a vessel of its own for the AIS; a plugin raises
 * the emergency for it, or for our boat with its MMSI in the path.
 *
 * @returns The MMSI; null when no beacon speaks.
 * @example beaconOf(item) // '972123456', for notifications.mob.972123456
 */
export function beaconOf({ context, path }: INotification): string | null {
  return (context === 'self' ? path : context).match(MMSIS)?.find(mmsi => aisBeacon(mmsi)) ?? null;
}

/** Who speaks in an emergency. */
export function emergencySource(item: INotification): TEmergencySource {
  if (beaconOf(item)) return 'beacon';
  return isOwn(item) ? 'own' : 'vessel';
}

/**
 * How far a position is from a call in time, both as Signal K dates them.
 *
 * @returns The time in ms; null when the position is not the one of the call.
 */
export function timeFromCall(positionAt: number | undefined, since: string): number | null {
  const time = positionAt === undefined ? NaN : Math.abs(positionAt - Date.parse(since));
  return time <= CALL_TOLERANCE_MS ? time : null;
}

/** What the AIS says of a vessel. Its Signal K context has its MMSI too. */
export function vesselIdentity(context: string, target: AisTrack | undefined): IVesselIdentity {
  const vessel = target?.type === 'vessel' || target?.type === 'sar' ? target : undefined;
  return {
    name: target?.name?.trim() || null,
    callsign: vessel?.callsign ?? null,
    mmsi: target?.mmsi ?? mmsiOf(context),
    type: vessel?.design?.aisShipType?.name ?? null,
    length: vessel?.design?.length?.overall ?? null
  };
}

/** Whether our boat moves: its course then says something, and so does a time to arrive. */
function isMoving({ speedOverGround }: OwnShipState): boolean {
  return (speedOverGround ?? 0) >= STOPPED_UNDER;
}

/**
 * How to go to a position from ours, in a straight line.
 *
 * @param ownShip Our boat. What Signal K timed out is missing.
 * @param target Where to go.
 * @returns The bearing, the distance, the way to turn and the time. No way to turn without a heading while the boat is
 * stopped: a wrong arrow is worse than none.
 * @example wayTo(ais.ownShip(), position)
 */
export function wayTo(ownShip: OwnShipState, target: GeoPosition | null): Pick<IEmergency, 'bearing' | 'distance' | 'turn' | 'eta'> {
  const from = ownPosition(ownShip);
  const bearing = bearingBetween(from, target);
  const distance = distanceBetween(from, target);
  const moving = isMoving(ownShip);
  const heading = ownShip.headingTrue ?? (moving ? ownShip.courseOverGroundTrue : undefined);
  return {
    bearing,
    distance,
    turn: bearing === null || heading === undefined ? null : angleTurn(heading * 180 / Math.PI, bearing),
    eta: distance === null || !moving ? null : distance / ownShip.speedOverGround! * 1000
  };
}

/** Our position, when it is a current one. */
export function ownPosition({ position, positionStale }: OwnShipState): Required<GeoPosition> | null {
  return !positionStale && isPosition(position) ? { latitude: position.latitude, longitude: position.longitude } : null;
}

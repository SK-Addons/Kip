import type { IOwnSituation } from '../app/core/notifications/emergencies.service';
import { emergencySource, emergencyType, type IEmergency } from '../app/core/notifications/emergency';
import type { INotification } from '../app/core/notifications/notifications.service';
import type { ISignalKNotification } from '../app/core/interfaces/signalk-interfaces';

/** What a fake notification may say of itself, beside its value. */
export interface FakeNotification extends Partial<Omit<INotification, 'value'>> {
  value?: Partial<ISignalKNotification>;
}

/** The status Signal K gives to a notification, nothing done yet. */
export const NOTIFICATION_STATUS = { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false };

/**
 * An alarm of our boat that sounds, managed by Signal K, with what the test changes.
 *
 * @example fakeNotification({ path: 'notifications.mob', value: { state: 'emergency' } })
 */
export function fakeNotification({ value, ...rest }: FakeNotification = {}): INotification {
  return {
    context: 'self', path: 'notifications.propulsion.port.temperature', since: '2026-01-01T00:00:00.000Z', live: true, fromZone: false, ...rest,
    value: { state: 'alarm', method: ['visual', 'sound'], message: 'Engine hot', id: 'a987be59', status: NOTIFICATION_STATUS, ...value }
  };
}

/** The sensors of a boat that has none. */
export const NO_SITUATION: IOwnSituation = { course: null, speed: null, heel: null, depth: null, windDirection: null, windSpeed: null };

/**
 * An emergency about which KIP knows nothing but what its notification says, with what the test changes.
 *
 * @example fakeEmergency({ item: fakeNotification({ path: 'notifications.fire', value: { state: 'emergency' } }), bearing: 48 })
 */
export function fakeEmergency({ item, ...rest }: Partial<IEmergency> & Pick<IEmergency, 'item'>): IEmergency {
  return {
    item, type: emergencyType(item), source: emergencySource(item), vessel: { name: null, callsign: null, mmsi: null, type: null, length: null },
    position: null, lastKnown: false, lastHeardAt: null, bearing: null, distance: null, turn: null, eta: null, ...rest
  };
}

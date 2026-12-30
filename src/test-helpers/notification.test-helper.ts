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

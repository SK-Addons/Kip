import { describe, expect, it } from 'vitest';
import type { INotification } from '../../../core/notifications/notifications.service';
import { fakeNotification, NOTIFICATION_STATUS } from '../../../../test-helpers/notification.test-helper';
import type { ISignalKNotification } from '../../../core/interfaces/signalk-interfaces';
import { orderNotifications, type INotificationGroup, type TNotificationSort } from './notification-order';

describe('orderNotifications (NT-5)', () => {
  /** A notification named by its message, raised at a minute of the hour. */
  const at = (message: string, state: ISignalKNotification['state'], minute: number, rest: Partial<INotification> & { location?: string; acknowledged?: boolean } = {}): INotification => {
    const { location, acknowledged = false, ...others } = rest;
    return fakeNotification({
      path: `notifications.electrical.${message}`, since: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(), ...others,
      value: { state, message, location, status: { ...NOTIFICATION_STATUS, acknowledged } }
    });
  };
  const order = (items: INotification[], sort: TNotificationSort = 'severity') => {
    const names = (list: INotification[]) => list.map(({ value }) => value.message);
    const groups = (list: INotificationGroup[]) => list.map(({ title, items: members }) => [title, ...names(members)]);
    const { emergencies, own, others } = orderNotifications(items, sort, context => context.toUpperCase());
    return { emergencies: names(emergencies), own: groups(own), others: groups(others) };
  };

  it('puts the emergencies apart, ours first, the oldest on top, whatever the sort and the acknowledgement', () => {
    const items = [
      at('theirs', 'emergency', 1, { context: 'v' }), at('new', 'emergency', 9), at('old', 'emergency', 3, { acknowledged: true }), at('engine', 'alarm', 0)
    ];
    for (const sort of ['severity', 'oldest', 'group'] as const) {
      expect(order(items, sort).emergencies).toEqual(['old', 'new', 'theirs']);
    }
    expect(order(items).own).toEqual([['', 'engine']]);
  });

  it('puts a beacon with our emergencies, even one raised for itself', () => {
    const items = [
      at('theirs', 'emergency', 1, { context: 'v' }), at('fire', 'emergency', 2), at('beacon', 'emergency', 3, { context: 'vessels.urn:mrn:imo:mmsi:972123456' })
    ];
    expect(order(items).emergencies).toEqual(['fire', 'beacon', 'theirs']);
  });

  it('sorts by level then the oldest, or the oldest then the level, each vessel section on its own', () => {
    const items = [
      at('warn-old', 'warn', 1), at('alarm-new', 'alarm', 8), at('alarm-old', 'alarm', 5, { acknowledged: true }), at('alert', 'alert', 1),
      at('their-alarm', 'alarm', 0, { context: 'v' }), at('their-warn', 'warn', 2, { context: 'v' })
    ];
    expect(order(items)).toMatchObject({ own: [['', 'alarm-old', 'alarm-new', 'warn-old', 'alert']], others: [['', 'their-alarm', 'their-warn']] });
    expect(order(items, 'oldest').own).toEqual([['', 'warn-old', 'alert', 'alarm-old', 'alarm-new']]);
  });

  it('groups ours by place, else by category, and the others by vessel, the most serious group first', () => {
    const items = [
      at('volts', 'warn', 1), at('amps', 'alert', 0),
      at('bilge', 'alarm', 7, { location: 'Engine room' }), at('oil', 'warn', 2, { location: 'Engine room' }),
      at('key', 'alert', 3, { path: 'notifications.freshWater.key' }),
      at('b', 'warn', 1, { context: 'b' }), at('a', 'alarm', 5, { context: 'a' })
    ];
    expect(order(items, 'group')).toMatchObject({
      own: [['Engine room', 'bilge', 'oil'], ['Electrical', 'volts', 'amps'], ['Fresh Water', 'key']],
      others: [['A', 'a'], ['B', 'b']]
    });
  });
});

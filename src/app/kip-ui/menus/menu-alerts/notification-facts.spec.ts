import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UnitsService } from '../../../core/data/units.service';
import { fakeNotification, NOTIFICATION_STATUS, type FakeNotification } from '../../../../test-helpers/notification.test-helper';
import { formatNumber as n } from '../../../widget-kit/text/number-format.util';
import { alarmFacts, joinedFacts } from './notification-facts';
import { formatTime } from './notification-format';

const NOW = Date.parse('2026-01-02T12:00:00.000Z');

describe('facts of a notification (NT-4)', () => {
  const alarm = (change: FakeNotification) => alarmFacts(fakeNotification(change), NOW).map(({ name, value }) => [name, value.replaceAll('\u200b', '')]);
  const joined = (value: FakeNotification['value']) => joinedFacts(fakeNotification({ value }), TestBed.inject(UnitsService)).map(({ name, value: text }) => [name, text]);

  it('says when it came to its level, how it warns, where on board and on which path', () => {
    expect(alarm({ since: '2026-01-02T03:04:00.000Z', value: { location: 'Engine room' } })).toEqual([
      ['Triggered', formatTime('2026-01-02T03:04:00.000Z', NOW)], ['Method', 'Visual, sound'], ['Location', 'Engine room'], ['Path', 'propulsion.port.temperature']
    ]);
  });

  it('says when it was acknowledged in place of its method, and leaves out what it does not have', () => {
    const acknowledgedAt = '2026-01-02T03:10:00.000Z' as never;
    expect(alarm({ value: { method: [], status: { ...NOTIFICATION_STATUS, acknowledged: true, acknowledgedAt } } })).toContainEqual(['Ack at', formatTime(acknowledgedAt, NOW)]);
    expect(alarm({ value: { state: 'normal', method: [] } }).map(([name]) => name)).toEqual(['Triggered', 'Path']);
  });

  it('shows the position on two lines, then the data as they come: numbers and short texts only, eight at most', () => {
    expect(joined({ position: { latitude: 45.465, longitude: -73.502 }, data: { source: 'ais', cpa: 111.4567, count: 3, list: [1], long: 'x'.repeat(25), object: {} } })).toEqual([
      ['Raised at', "45° 27.90' N\n073° 30.12' W"], ['Source', 'ais'], ['Cpa', n(111.46, 2)], ['Count', '3']
    ]);
    expect(joined({ data: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`n${index}`, index])) })).toHaveLength(8);
    expect(joined({})).toEqual([]);
  });
});

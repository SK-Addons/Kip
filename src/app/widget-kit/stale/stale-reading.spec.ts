import { describe, expect, it } from 'vitest';
import { FRESH_STALENESS, type IPathStaleness, type IPathUpdate } from '../../core/data/data.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { shownValue } from '../../core/widget/widget-reading';
import { isStale, withStaleness } from './stale-reading';

const stale = (lastValue: unknown, since = new Date('2026-01-01T10:02:00Z')): IPathStaleness => ({ stale: true, since, lastValue });
const update = (value: unknown, staleness: IPathStaleness = FRESH_STALENESS): IPathUpdate =>
  ({ data: { value, timestamp: new Date('2026-01-01T10:00:00Z') }, state: States.Normal, staleness, meta: null });

describe('stale-reading helpers', () => {
  it('tells a stale reading from a staleness object or a flag', () => {
    expect(isStale(stale(1))).toBe(true);
    expect(isStale(FRESH_STALENESS)).toBe(false);
    expect(isStale(true)).toBe(true);
    expect(isStale(null)).toBe(false);
    expect(isStale(undefined)).toBe(false);
  });

  it('shows the last good value while stale, else the current value (null when the sensor has none)', () => {
    expect(shownValue(update(null, stale(12.5)))).toBe(12.5);
    expect(shownValue(update(13.1))).toBe(13.1);
    expect(shownValue(update(null))).toBeNull();
  });

  it('keeps only stale readings per key, and the same map while nothing changes', () => {
    const first = withStaleness(undefined, 'voltage', stale(12.5));
    expect(first).toEqual({ voltage: stale(12.5) });
    expect(withStaleness(first, 'voltage', stale(12.5))).toBe(first);
    expect(withStaleness(first, 'current', FRESH_STALENESS)).toBe(first);

    const both = withStaleness(first, 'current', stale(-0.6));
    expect(Object.keys(both!)).toEqual(['voltage', 'current']);
    expect(withStaleness(both, 'voltage', FRESH_STALENESS)).toEqual({ current: stale(-0.6) });
    expect(withStaleness(first, 'voltage', FRESH_STALENESS)).toBeUndefined();
  });

  it('records a new stale period as a change', () => {
    const first = withStaleness(undefined, 'voltage', stale(12.5));
    const later = withStaleness(first, 'voltage', stale(12.4, new Date('2026-01-01T11:00:00Z')));
    expect(later).not.toBe(first);
    expect(later?.['voltage']?.since?.toISOString()).toBe('2026-01-01T11:00:00.000Z');
  });
});

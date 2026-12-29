import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { NO_READING, type Reading } from '../../core/widget/widget-reading';
import { highestSeen, type NamedReadings } from './highest-seen';

const amps = (value: number | null, unit = 'A'): Reading<number> => ({ ...NO_READING, received: true, value, unit });

describe('highestSeen', () => {
  it('keeps the highest value of each reading, also once it left the list', () => {
    const readings = signal<NamedReadings>([['a', amps(3)], ['b', amps(null)]]);
    const highest = highestSeen(readings);
    expect([highest('a'), highest('b')]).toEqual([3, 0]);
    readings.set([['a', amps(8)], ['b', amps(1)]]);
    expect([highest('a'), highest('b')]).toEqual([8, 1]);
    readings.set([['a', amps(2)]]);
    expect([highest('a'), highest('b')]).toEqual([8, 1]);
  });

  it('starts again in another unit', () => {
    const readings = signal<NamedReadings>([['a', amps(90, 'l/h')]]);
    const highest = highestSeen(readings);
    expect(highest('a')).toBe(90);
    readings.set([['a', amps(20, 'g/h')]]);
    expect(highest('a')).toBe(20);
  });
});

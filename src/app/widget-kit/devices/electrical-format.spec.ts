import { describe, expect, it } from 'vitest';
import { States } from '../../core/interfaces/signalk-interfaces';
import { NO_READING } from '../../core/widget/widget-reading';
import { ratingOf, zoneBands } from './electrical-format';

describe('ratingOf', () => {
  it('takes the range of Signal K before the option, and nothing else than a number above zero', () => {
    const reading = { ...NO_READING, range: { min: 0, max: 16 } };
    expect(ratingOf(reading, 30)).toBe(16);
    expect(ratingOf(NO_READING, 30)).toBe(30);
    expect([ratingOf(NO_READING, 0), ratingOf(NO_READING, '30'), ratingOf(NO_READING)]).toEqual([null, null, null]);
  });
});

describe('zoneBands', () => {
  it('gives the zones in percent of the bar, cut at its end', () => {
    const zones = [{ lower: 12, upper: 14, state: States.Warn }, { lower: 14, state: States.Alarm }];
    expect(zoneBands({ ...NO_READING, zones }, 16)).toEqual([
      { left: 75, width: 12.5, color: 'var(--kip-zone-warn-color)' }, { left: 87.5, width: 12.5, color: 'var(--kip-zone-alarm-color)' }
    ]);
  });
});

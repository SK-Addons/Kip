import { describe, expect, it } from 'vitest';
import { directionBars } from './direction-bars';

describe('directionBars', () => {
  it('gives the mean of each slice, newest first, without a bar where there is no reading', () => {
    const readings = [{ x: 190, ts: 1050 }, { x: 200, ts: 1210 }, { x: 210, ts: 1240 }];

    expect(directionBars(readings, 1250, 300, 3)).toEqual([{ slice: 0, mean: 205 }, { slice: 2, mean: 190 }]);
  });

  it('keeps the past bars still while readings arrive, then moves them down one place', () => {
    const readings = [{ x: 190, ts: 1110 }, { x: 196, ts: 1190 }, { x: 200, ts: 1210 }];
    const past = (now: number, ...more: { x: number, ts: number }[]) =>
      directionBars([...readings, ...more], now, 300, 3).find(bar => bar.mean === 193)?.slice;

    expect(past(1210)).toBe(1);
    expect(past(1299, { x: 230, ts: 1299 })).toBe(1);
    expect(past(1301, { x: 230, ts: 1301 })).toBe(2);
  });

  it('leaves out readings that are missing or older than the slices', () => {
    expect(directionBars([{ x: Number.NaN, ts: 1210 }, { x: 100, ts: 900 }], 1250, 300, 3)).toEqual([]);
  });
});

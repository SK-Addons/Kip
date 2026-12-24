import { describe, expect, it } from 'vitest';
import { directionBars } from './direction-bars';

describe('directionBars', () => {
  it('gives the mean of each slice, without a bar where there is no reading', () => {
    const readings = [{ x: 190, y: 1050 }, { x: Number.NaN, y: 1150 }, { x: 200, y: 1210 }, { x: 210, y: 1240 }];

    expect(directionBars(readings, 100)).toEqual([{ start: 1000, mean: 190 }, { start: 1200, mean: 205 }]);
  });

  it('keeps the past bars as they are when readings arrive', () => {
    const readings = [{ x: 190, y: 1110 }, { x: 196, y: 1190 }, { x: 200, y: 1210 }];
    const past = { start: 1100, mean: 193 };

    expect(directionBars(readings, 100)[0]).toEqual(past);
    expect(directionBars([...readings, { x: 230, y: 1299 }, { x: 231, y: 1301 }], 100)[0]).toEqual(past);
  });
});

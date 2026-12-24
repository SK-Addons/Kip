import { describe, expect, it } from 'vitest';
import { directionBars } from './direction-bars';

describe('directionBars', () => {
  it('gives the mean of each slice, newest first, without a bar where there is no point', () => {
    const points = [{ x: 200, y: 0 }, { x: 210, y: 20 }, { x: 190, y: 250 }];

    expect(directionBars(points, 300, 3)).toEqual([{ slice: 0, mean: 205 }, { slice: 2, mean: 190 }]);
  });

  it('counts the oldest point of the window, and leaves out readings that are missing or older', () => {
    const points = [{ x: 200, y: 300 }, { x: Number.NaN, y: 10 }, { x: 100, y: 301 }];

    expect(directionBars(points, 300, 3)).toEqual([{ slice: 2, mean: 200 }]);
  });
});

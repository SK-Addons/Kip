import { describe, expect, it } from 'vitest';
import { drawingScale, extremes } from './chart-marks';

describe('extremes', () => {
  it('finds the highest and the lowest point among those shown', () => {
    const points = [{ x: 0, y: 99 }, { x: 10, y: 4 }, { x: 20, y: 8 }, { x: 30, y: 6 }];

    expect(extremes(points, false, 5, 30)).toEqual({ highest: { x: 20, y: 8 }, lowest: { x: 10, y: 4 } });
  });

  it('reads the value on the other axis of a vertical chart', () => {
    const points = [{ x: 4, y: 10 }, { x: 8, y: 20 }];

    expect(extremes(points, true, 0, 30)).toEqual({ highest: { x: 8, y: 20 }, lowest: { x: 4, y: 10 } });
  });

  it('finds none without a point shown', () => {
    expect(extremes([{ x: 1, y: Number.NaN }, { x: 50, y: 3 }], false, 0, 30)).toBeNull();
  });
});

describe('drawingScale', () => {
  it('follows the smaller side of the chart, within limits', () => {
    expect(drawingScale({ width: 480, height: 480 })).toBe(1);
    expect(drawingScale({ width: 480, height: 180 })).toBe(0.75);
    expect(drawingScale({ width: 10, height: 10 })).toBe(0.6);
  });
});

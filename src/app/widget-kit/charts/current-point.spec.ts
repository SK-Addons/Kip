import type { Chart } from 'chart.js';
import { describe, expect, it, vi } from 'vitest';
import { currentPoint, drawCurrentPoint, drawingScale } from './current-point';

function chartWith(points: { x: number, y: number, skip?: boolean }[], indexAxis: 'x' | 'y', crossing?: { x: number, y: number }) {
  const interpolate = vi.fn(() => crossing);
  const chart = {
    options: { indexAxis }, chartArea: { left: 0, top: 10, right: 100, bottom: 90 },
    getDatasetMeta: () => ({ dataset: { points, interpolate } })
  } as unknown as Chart<'line'>;
  return { chart, interpolate };
}

describe('currentPoint', () => {
  it('is where the curve meets the right edge, or the top of a vertical chart', () => {
    const horizontal = chartWith([{ x: 90, y: 40 }, { x: 110, y: 60 }], 'x', { x: 100, y: 50 });
    expect(currentPoint(horizontal.chart, 0)).toEqual({ x: 100, y: 50 });
    expect(horizontal.interpolate).toHaveBeenCalledWith({ x: 100, y: 10 }, 'x');

    const vertical = chartWith([{ x: 40, y: 20 }, { x: 60, y: 0 }], 'y', { x: 50, y: 10 });
    expect(currentPoint(vertical.chart, 0)).toEqual({ x: 50, y: 10 });
    expect(vertical.interpolate).toHaveBeenCalledWith({ x: 100, y: 10 }, 'y');
  });

  it('is the last point while it has not reached the edge', () => {
    expect(currentPoint(chartWith([{ x: 60, y: 40 }], 'x').chart, 0)).toEqual({ x: 60, y: 40 });
  });

  it('is nowhere while the last point has no value', () => {
    expect(currentPoint(chartWith([{ x: 50, y: 40 }, { x: 60, y: 90, skip: true }], 'x').chart, 0)).toBeNull();
  });

  it('is nowhere without a point, or once the line has left the chart', () => {
    expect(currentPoint(chartWith([], 'x').chart, 0)).toBeNull();
    expect(currentPoint(chartWith([{ x: -5, y: 40 }], 'x').chart, 0)).toBeNull();
  });
});

describe('drawingScale', () => {
  it('follows the smaller side of the chart, within limits', () => {
    expect(drawingScale({ width: 480, height: 480 })).toBe(1);
    expect(drawingScale({ width: 480, height: 180 })).toBe(0.75);
    expect(drawingScale({ width: 10, height: 10 })).toBe(0.6);
  });
});

describe('drawCurrentPoint', () => {
  function drawnOn(points: { x: number, y: number }[]) {
    const drawn: { radius: number, color: string, alpha: number }[] = [];
    let radius = 0;
    const ctx = {
      fillStyle: '', globalAlpha: 1, save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(),
      arc: (_x: number, _y: number, r: number) => { radius = r; },
      fill: () => drawn.push({ radius, color: ctx.fillStyle, alpha: ctx.globalAlpha })
    };
    drawCurrentPoint(Object.assign(chartWith(points, 'x').chart, { ctx, width: 480, height: 240 }), 0, { color: 'blue', contrast: 'white' });
    return drawn;
  }

  it("draws a contrast dot in a halo of the line's colour", () => {
    expect(drawnOn([{ x: 60, y: 40 }])).toEqual([{ radius: 10, color: 'blue', alpha: 0.3 }, { radius: 6, color: 'white', alpha: 1 }]);
  });

  it('draws nothing without a point', () => {
    expect(drawnOn([])).toEqual([]);
  });
});

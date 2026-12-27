import type { Chart } from 'chart.js';
import { describe, expect, it, vi } from 'vitest';
import { fillBetween } from './layer-gradient';

function chartWith(...lines: number[][]) {
  const ctx = {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), closePath: vi.fn(), rect: vi.fn(), clip: vi.fn(), fill: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), bezierCurveTo: vi.fn(), fillStyle: ''
  };
  const chart = {
    ctx, chartArea: { left: 0, top: 0, width: 100, height: 100 },
    data: { datasets: lines.map(() => ({ borderColor: 'orange' })) },
    getDatasetMeta: (index: number) => ({
      dataset: { points: lines[index].map((y, x) => ({ x, y, cp1x: x, cp1y: y, cp2x: x, cp2y: y })) }
    })
  };
  return { ctx, chart: chart as unknown as Chart<'line'> };
}

describe('fillBetween', () => {
  it('goes from the upper line down to the lower one, and no further', () => {
    const { ctx, chart } = chartWith([80, 60], [40, 30]);
    fillBetween(chart, 1, 0);

    const reached = ctx.lineTo.mock.calls.map(([, y]) => y as number);
    expect(reached).toEqual([...reached].sort((a, b) => a - b));
    expect(reached[0]).toBeGreaterThan(30);
    expect(reached.at(-1)).toBe(60);
    expect(ctx.bezierCurveTo.mock.calls.at(-1)?.at(-1)).toBe(80);
  });

  it.each([
    ['before there is a line', [80], [40]],
    ['for an empty layer', [80, 60], [80, 60]]
  ])('draws nothing %s', (_, lower, upper) => {
    const { ctx, chart } = chartWith(lower, upper);
    fillBetween(chart, 1, 0);
    expect(ctx.fill).not.toHaveBeenCalled();
  });
});

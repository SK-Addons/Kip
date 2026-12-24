import { describe, expect, it, vi } from 'vitest';
import type { ScriptableContext } from 'chart.js';

// The colour is read on a canvas, which the test page does not have: this one keeps the colour as it was set.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '' } as unknown as RenderingContext);
import { gradientFill, withAlpha } from './gradient-fill';

/** A chart whose value 0 is at pixel 100 and value 10 at pixel 0 (horizontal), or the other way round (vertical). */
function context(rows: { x: number, y: number }[], vertical = false) {
  const stops: [number, string][] = [];
  const createLinearGradient = vi.fn((...line: number[]) => ({ line, addColorStop: (at: number, color: string) => stops.push([at, color]) }));
  const scale = { min: 0, max: 10, getPixelForValue: (v: number) => vertical ? v * 10 : 100 - v * 10 };
  const chart = {
    options: { indexAxis: vertical ? 'y' : 'x' }, scales: { x: scale, y: scale },
    chartArea: { left: 0, top: 0, right: 100, bottom: 100 }, ctx: { createLinearGradient }
  };
  return { ctx: { chart, dataset: { data: rows } } as unknown as ScriptableContext<'line'>, createLinearGradient, stops };
}

describe('gradientFill', () => {
  it('fades from the highest point to the bottom of a horizontal chart', () => {
    const { ctx, createLinearGradient, stops } = context([{ x: 1, y: 4 }, { x: 2, y: 8 }]);
    gradientFill('#0000ff', { curve: 0.5, edge: 0.02 })(ctx);

    expect(createLinearGradient).toHaveBeenCalledWith(0, 20, 0, 100);
    expect(stops).toEqual([[0, 'rgba(0, 0, 255, 0.5)'], [1, 'rgba(0, 0, 255, 0.02)']]);
  });

  it('fades to the low side of a vertical chart', () => {
    const { ctx, createLinearGradient } = context([{ x: 4, y: 1 }, { x: 8, y: 2 }], true);
    gradientFill('#0000ff')(ctx);

    expect(createLinearGradient).toHaveBeenCalledWith(80, 0, 0, 0);
  });

  it('keeps its gradient while nothing changes', () => {
    const { ctx, createLinearGradient } = context([{ x: 1, y: 4 }]);
    const fill = gradientFill('#0000ff');

    expect(fill(ctx)).toBe(fill(ctx));
    expect(createLinearGradient).toHaveBeenCalledTimes(1);
  });
});

describe('withAlpha', () => {
  it('replaces the opacity of a colour', () => {
    expect(withAlpha('rgba(6, 59, 113, 0.75)', 0.5)).toBe('rgba(6, 59, 113, 0.5)');
  });
});

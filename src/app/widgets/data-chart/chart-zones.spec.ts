import type { Chart, ScriptableContext } from 'chart.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkZone } from '../../core/interfaces/signalk-interfaces';
import type { ITheme } from '../../core/theme/theme.service';
import { chartZones, coloredParts, zoneLineColor } from './chart-zones';

const zone = (state: string, lower?: number, upper?: number) => ({ state, lower, upper }) as ISkZone;
const engine = [zone('alert', 90, 95), zone('warn', 95, 100), zone('alarm', 100)];
const theme = { zoneAlert: 'yellow', zoneWarn: 'orange', zoneAlarm: 'red' } as ITheme;

/** A chart whose value scale goes from the bottom, at 200 px, to the top. */
function chartFrom(min: number, max: number, vertical = false) {
  const stops: [number, string][] = [];
  const rects: { color: string, rect: number[] }[] = [];
  const createLinearGradient = vi.fn(() => ({ addColorStop: (at: number, color: string) => stops.push([Math.round(at * 100) / 100, color]) }));
  const ctx = {
    fillStyle: '', save: vi.fn(), restore: vi.fn(), createLinearGradient,
    fillRect: (...rect: number[]) => rects.push({ color: ctx.fillStyle, rect })
  };
  const scale = { min, max, getPixelForValue: (value: number) => vertical ? (value - min) / (max - min) * 200 : 200 - (value - min) / (max - min) * 200 };
  const chart = {
    ctx, width: 480, height: 240, options: { indexAxis: vertical ? 'y' : 'x' }, scales: { [vertical ? 'x' : 'y']: scale },
    chartArea: { left: 0, right: 400, top: 0, bottom: 200, width: 400, height: 200 }
  } as unknown as Chart<'line'>;
  return { chart, stops, rects, createLinearGradient };
}

describe('coloredParts', () => {
  it.each([
    { min: 80, max: 105, parts: [[90, 95, 'yellow'], [95, 100, 'orange'], [100, 105, 'red']] },
    { min: 50, max: 95, parts: [[90, 95, 'yellow']] },
    { min: 50, max: 85, parts: [] },
    { min: 97, max: 103, parts: [[97, 100, 'orange'], [100, 103, 'red']] }
  ])('gives what a scale from $min to $max shows of the zones', ({ min, max, parts }) => {
    expect(coloredParts(engine, min, max, theme).map(({ from, to, color }) => [from, to, color])).toEqual(parts);
  });

  it('puts the zone that starts last on top, and gives the rest back to the one under it', () => {
    expect(coloredParts([zone('warn', 0, 100), zone('alarm', 40, 60)], 0, 100, theme).map(({ from, to, color }) => [from, to, color]))
      .toEqual([[0, 40, 'orange'], [40, 60, 'red'], [60, 100, 'orange']]);
  });

  it('leaves out a state without a colour', () => {
    expect(coloredParts([zone('normal', 0, 50)], 0, 100, theme)).toEqual([]);
  });
});

describe('zoneLineColor', () => {
  const draw = (paint: ReturnType<typeof zoneLineColor>, chart: Chart<'line'>) =>
    typeof paint === 'function' ? paint({ chart } as ScriptableContext<'line'>) : paint;

  it('changes colour sharply at each limit of a zone', () => {
    const { chart, stops } = chartFrom(80, 120);
    draw(zoneLineColor('blue', [zone('warn', 90, 100)], theme), chart);

    expect(stops).toEqual([[0, 'blue'], [0.25, 'blue'], [0.25, 'orange'], [0.5, 'orange'], [0.5, 'blue']]);
  });

  it('is the colour of the line without a zone, or while the scale shows none', () => {
    expect(zoneLineColor('blue', [], theme)).toBe('blue');
    expect(draw(zoneLineColor('blue', engine, theme), chartFrom(0, 50).chart)).toBe('blue');
  });

  it('builds its gradient again only when the scale changes', () => {
    const { chart, createLinearGradient } = chartFrom(80, 120);
    const paint = zoneLineColor('blue', engine, theme);
    draw(paint, chart);
    draw(paint, chart);
    expect(createLinearGradient).toHaveBeenCalledTimes(1);

    Object.assign(chart.scales['y'], { max: 130 });
    draw(paint, chart);
    expect(createLinearGradient).toHaveBeenCalledTimes(2);
  });
});

describe('chartZones', () => {
  it('follows the zones, the theme and the scale from one drawing to the next', () => {
    const shown = { zones: [zone('alarm', 100)], theme, bands: true };
    const { chart, rects } = chartFrom(0, 200);
    const { afterDatasetsDraw } = chartZones(() => shown);
    const draw = () => {
      rects.length = 0;
      (afterDatasetsDraw as (chart: Chart<'line'>) => void)(chart);
      return [...rects];
    };
    expect(draw()).toEqual([{ color: 'red', rect: [400, 0, 3, 100] }]);

    shown.zones = [zone('warn', 100)];
    expect(draw()).toEqual([{ color: 'orange', rect: [400, 0, 3, 100] }]);

    shown.theme = { ...theme, zoneWarn: 'brown' };
    expect(draw()).toEqual([{ color: 'brown', rect: [400, 0, 3, 100] }]);

    Object.assign(chart.scales['y'], { max: 90 });
    expect(draw()).toEqual([]);
  });

  let bands = true;
  beforeEach(() => bands = true);
  const plugin = chartZones(() => ({ zones: [zone('alarm', 100)], theme, bands }));
  const drawn = (hook: 'beforeDraw' | 'afterDatasetsDraw', vertical: boolean) => {
    const { chart, rects } = chartFrom(0, 200, vertical);
    (plugin[hook] as (chart: Chart<'line'>) => void)(chart);
    return rects.map(({ rect }) => rect);
  };

  it('draws a band across the chart, and a line along the scale', () => {
    expect(drawn('beforeDraw', false)).toEqual([[0, 0, 400, 100]]);
    expect(drawn('afterDatasetsDraw', false)).toEqual([[400, 0, 3, 100]]);
  });

  it('leaves out the bands and keeps the line along the scale', () => {
    bands = false;
    expect(drawn('beforeDraw', false)).toEqual([]);
    expect(drawn('afterDatasetsDraw', false)).toEqual([[400, 0, 3, 100]]);
  });

  it('turns with a vertical chart, whose scale is above', () => {
    expect(drawn('beforeDraw', true)).toEqual([[100, 0, 100, 200]]);
    expect(drawn('afterDatasetsDraw', true)).toEqual([[100, -3, 100, 3]]);
  });
});

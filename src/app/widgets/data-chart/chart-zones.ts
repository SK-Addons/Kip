import type { Chart, Plugin, ScriptableContext } from 'chart.js';
import type { ISkZone } from '../../core/interfaces/signalk-interfaces';
import { zoneThemeColor } from '../../core/theme/theme-colors.util';
import type { ITheme } from '../../core/theme/theme.service';
import { withAlpha } from '../../widget-kit/charts/gradient-fill';
import { drawingScale } from '../../widget-kit/charts/current-point';
import { zonesOnScale } from '../../widget-kit/gauges/zones-highlight.util';

/** The zones of the charted path, and how to draw them. */
export interface IChartZones {
  /** In the unit of the chart. */
  zones: readonly ISkZone[];
  theme: ITheme;
  /** Draws the bands behind the curve. The line along the scale is always there. */
  bands: boolean;
}

/** Opacity of the bands behind the curve: the same in every theme, enough to tell the colours apart on a white card. */
const BAND_OPACITY = 0.12;

/** A part of the value scale in one colour. */
export interface IColoredPart {
  from: number;
  to: number;
  color: string;
}

/**
 * The parts of a value scale that zones colour, one after the other. Where zones overlap, the one that starts last is on
 * top, as on the gauges. A zone out of the scale, or whose state has no colour, gives none.
 *
 * @param zones Zones in the unit of the scale.
 * @param min The lowest value of the scale.
 * @param max Its highest value.
 * @param theme Gives the colours of the zones.
 * @returns The parts, from the lowest to the highest.
 * @example coloredParts([{ state: 'alarm', lower: 100 }], 80, 105, theme) // [{ from: 100, to: 105, color: theme.zoneAlarm }]
 */
export function coloredParts(zones: readonly ISkZone[], min: number, max: number, theme: ITheme): IColoredPart[] {
  const shown = zonesOnScale(zones, min, max);
  const limits = [...new Set(shown.flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
  return limits.slice(1).flatMap((to, i) => {
    const from = limits[i];
    const zone = shown.filter(candidate => candidate.from <= from && candidate.to >= to).at(-1);
    const color = zoneThemeColor(zone?.state, theme);
    return color ? [{ from, to, color }] : [];
  });
}

const isVertical = (chart: Chart): boolean => chart.options.indexAxis === 'y';
const valueScale = (chart: Chart) => chart.scales[isVertical(chart) ? 'x' : 'y'];

/**
 * Chart.js plugin that draws the zones of the data chart: a pale band behind the curve for each one, and a line in its colour
 * along the value scale. They follow the scale at each drawing.
 *
 * @param zones The zones now. Read at each drawing.
 * @returns The plugin, for the `plugins` of the chart, before the one that marks the current value: it draws over them.
 * @example new Chart(ctx, { type: 'line', data, options, plugins: [chartZones(() => zones), marks] });
 */
export function chartZones(zones: () => IChartZones): Plugin<'line'> {
  const partsOf = lastParts();
  return {
    id: 'kipDataChartZones',
    beforeDraw: chart => {
      const { chartArea } = chart;
      const shown = zones();
      if (!shown.bands) return;
      drawParts(chart, partsOf(chart, shown), ({ band }, start, size) => {
        chart.ctx.fillStyle = band;
        if (isVertical(chart)) chart.ctx.fillRect(start, chartArea.top, size, chartArea.height);
        else chart.ctx.fillRect(chartArea.left, start, chartArea.width, size);
      });
    },
    afterDatasetsDraw: chart => {
      const { chartArea } = chart;
      const width = Math.max(2, Math.round(3 * drawingScale(chart)));
      drawParts(chart, partsOf(chart, zones()), ({ color }, start, size) => {
        chart.ctx.fillStyle = color;
        if (isVertical(chart)) chart.ctx.fillRect(start, chartArea.top - width, size, width);
        else chart.ctx.fillRect(chartArea.right, start, width, size);
      });
    }
  };
}

/** A coloured part, with the colour of its band ready. */
type DrawnPart = IColoredPart & { band: string };

/** Gives the parts to draw, worked out again only when the zones, the theme or the scale change: a chart draws many times a second. */
function lastParts(): (chart: Chart, zones: IChartZones) => DrawnPart[] {
  let known: unknown[] = [];
  let parts: DrawnPart[] = [];
  return (chart, { zones, theme }) => {
    const scale = valueScale(chart);
    const now = [zones, theme, scale?.min, scale?.max];
    if (now.some((value, i) => value !== known[i])) {
      known = now;
      parts = !scale ? [] : coloredParts(zones, scale.min, scale.max, theme)
        .map(part => ({ ...part, band: withAlpha(part.color, BAND_OPACITY) }));
    }
    return parts;
  };
}

/** Calls `draw` for each part, with its place along the value scale in pixels. */
function drawParts(chart: Chart, parts: DrawnPart[], draw: (part: DrawnPart, start: number, size: number) => void): void {
  if (!parts.length) return;
  const scale = valueScale(chart);
  chart.ctx.save();
  for (const part of parts) {
    const [a, b] = [scale.getPixelForValue(part.from), scale.getPixelForValue(part.to)];
    // On whole pixels: zones side by side touch, without a pale line between them.
    const [start, end] = [Math.round(Math.min(a, b)), Math.round(Math.max(a, b))];
    draw(part, start, end - start);
  }
  chart.ctx.restore();
}

/**
 * The colour of a curve that takes the colour of each zone it crosses, and keeps its own elsewhere. A colour for Chart.js'
 * scriptable `borderColor`: one gradient across the value scale, whose colours change at the limits of the zones, built
 * again only when the scale or its size changes.
 *
 * @param color The colour of the curve.
 * @param zones Zones in the unit of the chart.
 * @param theme Gives the colours of the zones.
 * @returns The scriptable colour; the curve's own when there is no zone.
 * @example dataset.borderColor = zoneLineColor(theme.blue, zones, theme);
 */
export function zoneLineColor(color: string, zones: readonly ISkZone[], theme: ITheme): string | ((ctx: ScriptableContext<'line'>) => CanvasGradient | string) {
  if (!zones.length) return color;
  let cacheKey = '';
  let cached: CanvasGradient | string = color;
  return ({ chart }) => {
    const scale = valueScale(chart);
    if (!scale || !chart.chartArea) return color;
    const [start, end] = [scale.getPixelForValue(scale.min), scale.getPixelForValue(scale.max)];
    const key = [scale.min, scale.max, start, end].join('|');
    if (key === cacheKey) return cached;
    cacheKey = key;
    cached = color;
    const parts = coloredParts(zones, scale.min, scale.max, theme);
    if (!parts.length || start === end || !Number.isFinite(start) || !Number.isFinite(end)) return cached;

    const gradient = isVertical(chart) ? chart.ctx.createLinearGradient(start, 0, end, 0) : chart.ctx.createLinearGradient(0, start, 0, end);
    const at = (value: number) => Math.min(1, Math.max(0, (scale.getPixelForValue(value) - start) / (end - start)));
    // Two colours at the same place make a sharp change.
    let reached = 0;
    for (const part of parts) {
      gradient.addColorStop(reached, color);
      gradient.addColorStop(at(part.from), color);
      gradient.addColorStop(at(part.from), part.color);
      gradient.addColorStop(at(part.to), part.color);
      reached = at(part.to);
    }
    if (reached < 1) gradient.addColorStop(reached, color);
    cached = gradient;
    return cached;
  };
}

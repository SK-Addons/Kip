import type { ScriptableContext } from 'chart.js';

interface IPoint { x: number, y: number }

/** Opacity of a gradient fill, from 0 to 1. */
export interface IFillOpacity {
  /** At the curve's furthest point from the edge that the fill reaches. */
  curve: number;
  /** At that edge. */
  edge: number;
}

/**
 * Area fill of a line chart that fades out away from the line, from the curve's furthest point to the fill's edge: the
 * bottom of a horizontal chart, the scale's minimum side of a vertical one. A colour for Chart.js' scriptable
 * `backgroundColor`: the gradient is built once per update and reused while the chart area, the value scale and the data
 * stay the same. Give the points their own `pointBackgroundColor`, else Chart.js resolves this one for each of them.
 *
 * @param color A CSS colour, as the theme gives it. One that can't be parsed is used as it is.
 * @param opacity How strong the fill is at both ends.
 * @returns The scriptable colour.
 * @example dataset.backgroundColor = gradientFill(theme.blue, { curve: 0.5, edge: 0.02 });
 */
export function gradientFill(color: string, opacity: IFillOpacity = { curve: 0.35, edge: 0.02 }):
  (ctx: ScriptableContext<'line'>) => CanvasGradient | string {
  if (!colorChannels(color)) return () => color;
  let cacheKey = '';
  let cached: CanvasGradient | string = color;
  return ctx => {
    const chart = ctx.chart;
    const vertical = chart.options.indexAxis === 'y';
    const scale = chart.scales[vertical ? 'x' : 'y'];
    const area = chart.chartArea;
    if (!area || !scale) return color;
    const rows = (ctx.dataset?.data ?? []) as unknown as IPoint[];
    const first = rows[0];
    const last = rows[rows.length - 1];
    const key = [area.left, area.top, area.right, area.bottom, scale.min, scale.max, vertical ? 1 : 0,
      rows.length, vertical ? first?.y : first?.x, vertical ? last?.y : last?.x].join('|');
    if (key === cacheKey) return cached;
    cacheKey = key;
    cached = color;

    // From the curve's furthest point from the fill edge to that edge, so the fade spans the filled area whatever its
    // height. The fill ends at the bottom of a horizontal chart, also with an inverted scale.
    const to = vertical ? scale.getPixelForValue(scale.min) : area.bottom;
    // Pixels follow values monotonically: the furthest point is the lowest or the highest value.
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const row of rows) {
      const v = vertical ? row?.x : row?.y;
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (!Number.isFinite(to) || min > max) return cached;
    const pxMin = scale.getPixelForValue(min);
    const pxMax = scale.getPixelForValue(max);
    const from = Math.abs(pxMax - to) >= Math.abs(pxMin - to) ? pxMax : pxMin;
    if (!Number.isFinite(from) || from === to) return cached;
    const gradient = vertical
      ? chart.ctx.createLinearGradient(from, 0, to, 0)
      : chart.ctx.createLinearGradient(0, from, 0, to);
    gradient.addColorStop(0, withAlpha(color, opacity.curve));
    gradient.addColorStop(1, withAlpha(color, opacity.edge));
    cached = gradient;
    return gradient;
  };
}

/**
 * A theme colour with an opacity, for a canvas.
 *
 * @param color A CSS colour, as the theme gives it.
 * @param alpha The opacity, from 0 to 1, in place of the colour's own.
 * @returns The colour, or `color` itself when it can't be parsed.
 * @example withAlpha(theme.blue, 0.5)
 */
export function withAlpha(color: string, alpha: number): string {
  const channels = colorChannels(color);
  return channels ? `rgba(${channels.join(', ')}, ${alpha})` : color;
}

let probeCtx: CanvasRenderingContext2D | null | undefined;

/**
 * RGB channels of a CSS colour, parsed once on a private 1x1 canvas (the canvas normalises any colour
 * to '#rrggbb' or 'rgba(r, g, b, a)'). Null when the colour can't be parsed (empty, var(...)).
 */
function colorChannels(color: string): number[] | null {
  if (!color) return null;
  if (probeCtx === undefined) {
    try {
      probeCtx = document.createElement('canvas').getContext('2d');
    } catch {
      probeCtx = null;
    }
  }
  if (!probeCtx) return null;
  // An invalid colour leaves fillStyle unchanged: reset it to a sentinel and check it moved.
  probeCtx.fillStyle = '#010203';
  probeCtx.fillStyle = color;
  const normal = String(probeCtx.fillStyle);
  if (normal === '#010203' && color.trim().toLowerCase() !== '#010203') return null;
  const channels = normal.startsWith('#')
    ? [1, 3, 5].map(i => parseInt(normal.slice(i, i + 2), 16))
    : (normal.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  return channels.length === 3 ? channels : null;
}

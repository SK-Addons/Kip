import { formatNumber } from '../../widget-kit/text/number-format.util';
import { Chart, type Plugin } from 'chart.js';
import { currentPoint } from '../../widget-kit/charts/current-point';

interface IPoint { x: number, y: number }

/** What the marks show, and with which colours. */
export interface IChartMarks {
  /** Index of the dataset whose current value gets the dot. */
  mainLine: number;
  /** Marks the highest point of the first dataset. */
  maximum: boolean;
  /** Marks its lowest point. */
  minimum: boolean;
  decimals: number;
  color: string;
  contrast: string;
  background: string;
}

/** Size of what is drawn on the chart: 1 on a chart of 480 x 240 px, less on a small one. */
export function drawingScale(chart: { width: number, height: number }): number {
  return Math.min(1.3, Math.max(0.6, Math.min(chart.width / 480, chart.height / 240) || 0));
}

/** The highest and lowest of the points shown between two times. Null without any. */
export function extremes(points: readonly IPoint[], vertical: boolean, from: number, to: number): { highest: IPoint, lowest: IPoint } | null {
  const value = (point: IPoint) => vertical ? point.x : point.y;
  let highest: IPoint | null = null;
  let lowest: IPoint | null = null;
  for (const point of points) {
    const time = vertical ? point.y : point.x;
    if (!Number.isFinite(value(point)) || time < from || time > to) continue;
    if (!highest || value(point) > value(highest)) highest = point;
    if (!lowest || value(point) < value(lowest)) lowest = point;
  }
  return highest && lowest ? { highest, lowest } : null;
}

/**
 * Chart.js plugin that marks points of the data chart: the highest and the lowest value, each a small circle with its
 * number, and a dot on the current value. It draws with the chart, so the marks move with the curve.
 *
 * @param marks What to show now. Read at each drawing.
 * @returns The plugin, for the `plugins` of the chart.
 * @example new Chart(ctx, { type: 'line', data, options, plugins: [chartMarks(() => marks)] });
 */
export function chartMarks(marks: () => IChartMarks): Plugin<'line'> {
  return {
    id: 'kipDataChartMarks',
    afterDatasetsDraw: chart => {
      const shown = marks();
      chart.ctx.save();
      if (shown.maximum || shown.minimum) drawExtremes(chart, shown);
      drawCurrent(chart, shown);
      chart.ctx.restore();
    }
  };
}

function drawExtremes(chart: Chart<'line'>, marks: IChartMarks): void {
  const { x, y } = chart.scales;
  const vertical = chart.options.indexAxis === 'y';
  const time = vertical ? y : x;
  const found = extremes((chart.data.datasets[0]?.data ?? []) as IPoint[], vertical, time.min, time.max);
  if (!found) return;
  const { highest, lowest } = found;
  // A flat line has one extreme: its number is not written twice.
  const flat = highest === lowest;
  if (marks.maximum) drawExtreme(chart, marks, highest, vertical, true);
  if (marks.minimum && !(flat && marks.maximum)) drawExtreme(chart, marks, lowest, vertical, false);
}

function drawExtreme(chart: Chart<'line'>, marks: IChartMarks, point: IPoint, vertical: boolean, highest: boolean): void {
  const { ctx, scales, width, height } = chart;
  const scale = drawingScale(chart);
  const px = scales['x'].getPixelForValue(point.x);
  const py = scales['y'].getPixelForValue(point.y);

  ctx.beginPath();
  ctx.arc(px, py, 5 * scale, 0, 2 * Math.PI);
  ctx.fillStyle = marks.background;
  ctx.fill();
  ctx.lineWidth = 2.5 * scale;
  ctx.strokeStyle = marks.contrast;
  ctx.stroke();

  // The number is on the outer side of the curve, or on the other one when it would leave the chart.
  const size = 18 * scale;
  const text = formatNumber(vertical ? point.x : point.y, marks.decimals);
  ctx.font = `600 ${size}px ${Chart.defaults.font.family}`;
  const textWidth = ctx.measureText(text).width;
  const reversed = !!scales[vertical ? 'x' : 'y'].options.reverse;
  let tx = px;
  let ty = py;
  if (vertical) {
    const gap = 10 * scale + textWidth / 2;
    const side = highest !== reversed ? gap : -gap;
    const outside = px + side + textWidth / 2 > width || px + side - textWidth / 2 < 0;
    tx += outside ? -side : side;
  } else {
    const gap = 10 * scale + size / 2;
    const side = highest !== reversed ? -gap : gap;
    const outside = py + side - size / 2 < 0 || py + side + size / 2 > height;
    ty += outside ? -side : side;
  }
  tx = Math.min(width - textWidth / 2 - 2, Math.max(textWidth / 2 + 2, tx));
  ty = Math.min(height - size / 2, Math.max(size / 2, ty));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5 * scale;
  ctx.strokeStyle = marks.background;
  ctx.strokeText(text, tx, ty);
  ctx.fillStyle = marks.contrast;
  ctx.fillText(text, tx, ty);
}

/** The dot on the current value. */
function drawCurrent(chart: Chart<'line'>, marks: IChartMarks): void {
  const { ctx } = chart;
  const at = currentPoint(chart, marks.mainLine);
  if (!at) return;
  const scale = drawingScale(chart);
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = marks.color;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 12 * scale, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = marks.contrast;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 6 * scale, 0, 2 * Math.PI);
  ctx.fill();
}

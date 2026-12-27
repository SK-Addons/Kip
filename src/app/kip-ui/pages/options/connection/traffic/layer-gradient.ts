import type { Chart, LineElement } from 'chart.js';
import { withAlpha } from '../../../../../widget-kit/charts/gradient-fill';

interface ICurvePoint { x: number, y: number, cp1x: number, cp1y: number, cp2x: number, cp2y: number }

const BANDS = 12;
const LINE_OPACITY = 0.5;

/**
 * Fills the space between two lines of a stacked chart with a fade that follows both curves: from the upper line's
 * colour to nothing at the lower line. A canvas gradient can only go straight, so the space is filled in bands of the
 * same light colour, each reaching a little lower.
 *
 * @param chart The chart, being drawn.
 * @param upper Dataset index of the upper line. Its border colour is the fade's.
 * @param lower Dataset index of the lower line. Its points have the same x as those of the upper one.
 * @example beforeDatasetsDraw: chart => fillBetween(chart, 1, 0)
 */
export function fillBetween(chart: Chart<'line'>, upper: number, lower: number): void {
  const points = (index: number) =>
    ((chart.getDatasetMeta(index)?.dataset as LineElement | undefined)?.points ?? []) as unknown as ICurvePoint[];
  const top = points(upper);
  const bottom = points(lower);
  if (top.length < 2 || top.length !== bottom.length) return;
  // An empty layer, as the API's most of the time.
  if (top.every((point, i) => point.y === bottom[i].y)) return;

  const { ctx, chartArea: { left, top: areaTop, width, height } } = chart;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, areaTop, width, height);
  ctx.clip();
  ctx.fillStyle = withAlpha(String(chart.data.datasets[upper].borderColor), LINE_OPACITY / BANDS);
  for (let band = 1; band <= BANDS; band++) {
    // Both curves have their points and control points at the same x: this one is exactly between them.
    const y = (i: number, key: 'y' | 'cp1y' | 'cp2y') => top[i][key] + (bottom[i][key] - top[i][key]) * band / BANDS;
    ctx.beginPath();
    ctx.moveTo(top[0].x, top[0].y);
    for (let i = 1; i < top.length; i++) {
      const from = top[i - 1], to = top[i];
      ctx.bezierCurveTo(from.cp2x, from.cp2y, to.cp1x, to.cp1y, to.x, to.y);
    }
    ctx.lineTo(top[top.length - 1].x, y(top.length - 1, 'y'));
    for (let i = top.length - 1; i > 0; i--) {
      ctx.bezierCurveTo(top[i].cp1x, y(i, 'cp1y'), top[i - 1].cp2x, y(i - 1, 'cp2y'), top[i - 1].x, y(i - 1, 'y'));
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

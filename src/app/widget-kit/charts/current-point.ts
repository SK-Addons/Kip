import type { Chart, LineElement } from 'chart.js';

/**
 * Where a line of a streaming chart is now: where its curve meets the newest edge of the chart (the right one, or the
 * top of a vertical chart), or on its last point while that one has not reached the edge.
 *
 * @param chart The chart, being drawn.
 * @param datasetIndex The line's dataset.
 * @returns The place in pixels, or null when the line is not in the chart.
 * @example const at = currentPoint(chart, 0);
 */
export function currentPoint(chart: Chart<'line'>, datasetIndex: number): { x: number, y: number } | null {
  const { chartArea } = chart;
  const line = chart.getDatasetMeta(datasetIndex)?.dataset as LineElement | undefined;
  const last = line?.points?.at(-1) as { x: number, y: number, skip?: boolean } | undefined;
  // Skipped: a point without a value, which Chart.js puts at the foot of the chart.
  if (!line || !last || last.skip) return null;
  const vertical = chart.options.indexAxis === 'y';
  const past = vertical ? last.y < chartArea.top : last.x > chartArea.right;
  const edge = { x: chartArea.right, y: chartArea.top } as Parameters<LineElement['interpolate']>[0];
  const crossing = past ? line.interpolate(edge, vertical ? 'y' : 'x') : last;
  const at = (Array.isArray(crossing) ? crossing[0] : crossing) as { x: number, y: number } | undefined;
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
  return (vertical ? at.y > chartArea.bottom : at.x < chartArea.left) ? null : at;
}

/** Size of what is drawn on the chart: 1 on a chart of 480 x 240 px, less on a small one. */
export function drawingScale(chart: { width: number, height: number }): number {
  return Math.min(1.3, Math.max(0.6, Math.min(chart.width / 480, chart.height / 240) || 0));
}

/** Radius of the mark on the current value, its halo included, at a drawing scale of 1. */
export const CURRENT_POINT_RADIUS = 10;

/**
 * Marks where a line of a streaming chart is now: a dot in the contrast colour, in a halo of the line's colour. The
 * same on every chart.
 *
 * @param chart The chart, being drawn.
 * @param datasetIndex The line's dataset. Nothing is drawn when it is not in the chart.
 * @param colors `color`: the line's. `contrast`: the theme's.
 * @example drawCurrentPoint(chart, 0, { color: getColors('blue', theme).color, contrast: theme.contrast });
 */
export function drawCurrentPoint(chart: Chart<'line'>, datasetIndex: number, { color, contrast }: { color: string, contrast: string }): void {
  const at = currentPoint(chart, datasetIndex);
  if (!at) return;
  const { ctx } = chart;
  const scale = drawingScale(chart);
  ctx.save();
  for (const [radius, fill, alpha] of [[CURRENT_POINT_RADIUS, color, 0.3], [6, contrast, 1]] as const) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius * scale, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

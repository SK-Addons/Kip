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
  const last = line?.points?.at(-1) as { x: number, y: number } | undefined;
  if (!line || !last) return null;
  const vertical = chart.options.indexAxis === 'y';
  const past = vertical ? last.y < chartArea.top : last.x > chartArea.right;
  const edge = { x: chartArea.right, y: chartArea.top } as Parameters<LineElement['interpolate']>[0];
  const crossing = past ? line.interpolate(edge, vertical ? 'y' : 'x') : last;
  const at = (Array.isArray(crossing) ? crossing[0] : crossing) as { x: number, y: number } | undefined;
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
  return (vertical ? at.y > chartArea.bottom : at.x < chartArea.left) ? null : at;
}

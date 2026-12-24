interface IPoint { x: number, y: number }

/** Mean direction over one slice of the time window. */
export interface IDirectionBar {
  /** Place of the slice, 0 for the newest. */
  slice: number;
  /** Mean of the slice's directions, unwrapped as the points are. */
  mean: number;
}

/**
 * Means of the directions over equal slices of the time window, for the bars style. A slice without a point has no bar.
 *
 * @param points Directions (`x`) with their age in ms (`y`).
 * @param windowMs Length of the time window.
 * @param slices Number of slices.
 * @returns The bars, from the newest slice to the oldest.
 * @example directionBars([{ x: 200, y: 0 }, { x: 210, y: 100 }], 60_000, 20) // [{ slice: 0, mean: 205 }]
 */
export function directionBars(points: readonly IPoint[], windowMs: number, slices: number): IDirectionBar[] {
  const sums = Array.from({ length: slices }, () => ({ sum: 0, count: 0 }));
  for (const { x, y } of points) {
    if (!Number.isFinite(x) || y < 0 || y > windowMs) continue;
    const slice = sums[Math.min(slices - 1, Math.floor(y / windowMs * slices))];
    slice.sum += x;
    slice.count++;
  }
  return sums.flatMap(({ sum, count }, slice) => count ? [{ slice, mean: sum / count }] : []);
}

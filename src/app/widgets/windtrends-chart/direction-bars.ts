/** Mean direction over one slice of time. */
export interface IDirectionBar {
  /** When the slice begins, in ms. */
  start: number;
  /** Mean of the slice's readings. */
  mean: number;
}

/**
 * Means of the directions over equal slices of time, for the bars style. The slices follow the clock, not the age of
 * the readings: a past slice keeps its readings, so its bar does not change while it moves down the chart. A slice
 * without a reading has no bar.
 *
 * @param readings Directions (`x`), unwrapped as the chart's points are, with their time in ms (`y`), oldest first.
 * @param sliceMs Length of a slice.
 * @returns The bars, oldest first.
 * @example directionBars([{ x: 200, y: 61_000 }, { x: 210, y: 62_000 }], 3_000) // [{ start: 60_000, mean: 205 }]
 */
export function directionBars(readings: readonly { x: number, y: number }[], sliceMs: number): IDirectionBar[] {
  const slices = new Map<number, { sum: number, count: number }>();
  for (const { x, y } of readings) {
    if (!Number.isFinite(x)) continue;
    const start = Math.floor(y / sliceMs) * sliceMs;
    const slice = slices.get(start) ?? { sum: 0, count: 0 };
    slices.set(start, { sum: slice.sum + x, count: slice.count + 1 });
  }
  return [...slices].map(([start, { sum, count }]) => ({ start, mean: sum / count }));
}

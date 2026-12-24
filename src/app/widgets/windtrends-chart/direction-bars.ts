interface IReading {
  /** Direction, unwrapped as the chart's points are. */
  x: number;
  /** When it was read, in ms. */
  ts?: number;
}

/** Mean direction over one slice of the time window. */
export interface IDirectionBar {
  /** Place of the slice, 0 for the one in progress. */
  slice: number;
  /** Mean of the slice's readings. */
  mean: number;
}

/**
 * Means of the directions over equal slices of the time window, for the bars style. The slices follow the clock, not
 * the age of the readings: a past slice keeps its readings, so its bar only moves down one place when a new slice
 * begins. A slice without a reading has no bar.
 *
 * @param readings The directions and their times.
 * @param now The time now, in ms.
 * @param windowMs Length of the time window.
 * @param slices Number of slices.
 * @returns The bars, from the slice in progress to the oldest.
 * @example directionBars([{ x: 200, ts: 61_000 }, { x: 210, ts: 62_000 }], 63_000, 60_000, 20) // [{ slice: 0, mean: 205 }]
 */
export function directionBars(readings: readonly IReading[], now: number, windowMs: number, slices: number): IDirectionBar[] {
  const sliceMs = windowMs / slices;
  const current = Math.floor(now / sliceMs);
  const sums = Array.from({ length: slices }, () => ({ sum: 0, count: 0 }));
  for (const { x, ts } of readings) {
    if (!Number.isFinite(x) || ts === undefined) continue;
    const slice = sums[current - Math.floor(ts / sliceMs)];
    if (!slice) continue;
    slice.sum += x;
    slice.count++;
  }
  return sums.flatMap(({ sum, count }, slice) => count ? [{ slice, mean: sum / count }] : []);
}

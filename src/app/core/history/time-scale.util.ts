/** The time scale of a chart: a unit, counted by its period, or a fixed span. */
export type TimeScaleFormat = 'day' | 'hour' | 'minute' | 'second' | 'Last Minute' | 'Last 5 Minutes' | 'Last 30 Minutes';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/**
 * How long the time scale of a chart lasts.
 *
 * @param format A unit (`minute`) or a fixed span (`Last 5 Minutes`).
 * @param period The number of units; a fixed span ignores it.
 * @returns Milliseconds; 0 for a format KIP does not know.
 * @example timeScaleMs('minute', 10) // 600000
 */
export function timeScaleMs(format: TimeScaleFormat | undefined, period: number): number {
  const units = Math.max(0, period);
  switch (format) {
    case 'Last Minute': return MINUTE;
    case 'Last 5 Minutes': return 5 * MINUTE;
    case 'Last 30 Minutes': return 30 * MINUTE;
    case 'day': return units * 24 * HOUR;
    case 'hour': return units * HOUR;
    case 'minute': return units * MINUTE;
    case 'second': return units * SECOND;
    default: return 0;
  }
}

import { describe, expect, it } from 'vitest';
import type { TimeScaleFormat } from './dataset-stream.service';
import { timeScaleMs } from './time-scale.util';

describe('timeScaleMs', () => {
  it.each([
    ['second', 30, 30_000],
    ['minute', 10, 600_000],
    ['minute', 0.2, 12_000],
    ['hour', 2, 7_200_000],
    ['day', 1, 86_400_000],
    ['minute', -5, 0],
    ['Last Minute', 10, 60_000],
    ['Last 5 Minutes', 10, 300_000],
    ['Last 30 Minutes', 10, 1_800_000],
    ['fortnight', 1, 0]
  ])('%s × %s lasts %s ms', (format, period, expected) => {
    expect(timeScaleMs(format as TimeScaleFormat, period)).toBe(expected);
  });
});

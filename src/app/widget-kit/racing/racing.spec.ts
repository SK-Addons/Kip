import { describe, expect, it } from 'vitest';
import { formatClock } from './racing';

describe('formatClock', () => {
  it.each([
    [59, '0:59'],
    [3600, '1:00:00'],
    [-75, '-1:15'],
    [Number.NaN, '-:--']
  ])('%s s', (seconds, expected) => {
    expect(formatClock(seconds)).toBe(expected);
  });
});

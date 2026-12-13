import { describe, expect, it } from 'vitest';
import { adjustLinearScaleAndMajorTicks, formatTicks } from './dataScales.util';

describe('adjustLinearScaleAndMajorTicks', () => {
  it('keeps the user min and max as the scale ends', () => {
    const s = adjustLinearScaleAndMajorTicks(3, 19);
    expect([s.min, s.max]).toEqual([3, 19]);
    expect(s.majorTicks).toEqual([3, 4, 6, 8, 10, 12, 14, 16, 18, 19]);
    expect(s.labelTicks).toEqual([3, 8, 12, 16, 19]);
  });

  it('puts one minor tick halfway inside each step', () => {
    const s = adjustLinearScaleAndMajorTicks(0, 30);
    expect(s.majorTicks).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(s.minorTicks).toEqual([2.5, 7.5, 12.5, 17.5, 22.5, 27.5]);
  });

  it('skips a round tick or label that sits too close to an end', () => {
    const s = adjustLinearScaleAndMajorTicks(4.9, 8);
    expect(s.majorTicks).toEqual([4.9, 5.5, 6, 6.5, 7, 7.5, 8]);
    expect(s.labelTicks).toEqual([4.9, 6, 7, 8]);
    expect(adjustLinearScaleAndMajorTicks(4.5, 7.9).labelTicks).toEqual([4.5, 6, 7, 7.9]);
  });

  it('labels at most 6 numbers, evenly spaced when the ends allow it', () => {
    expect(adjustLinearScaleAndMajorTicks(0, 100).labelTicks).toEqual([0, 20, 40, 60, 80, 100]);
    expect(adjustLinearScaleAndMajorTicks(10, 16).labelTicks).toEqual([10, 12, 14, 16]);
    expect(adjustLinearScaleAndMajorTicks(-50, 50).labelTicks).toEqual([-50, -25, 0, 25, 50]);
    expect(adjustLinearScaleAndMajorTicks(0, 360).labelTicks).toEqual([0, 100, 200, 300, 360]);
  });

  it('gives exact decimal values (no floating point noise)', () => {
    const s = adjustLinearScaleAndMajorTicks(0, 1);
    expect(s.majorTicks).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    expect(s.minorTicks?.[2]).toBe(0.25);
    expect(adjustLinearScaleAndMajorTicks(0.01, 0.07).majorTicks).toEqual([0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07]);
  });

  it('takes options for the tick counts', () => {
    const s = adjustLinearScaleAndMajorTicks(0, 10, false, { minorPerMajor: 4, maxLabels: 3 });
    expect(s.majorTicks).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(s.minorTicks?.slice(0, 4)).toEqual([0.2, 0.4, 0.6, 0.8]);
    expect(s.labelTicks).toEqual([0, 5, 10]);
  });

  it('reverses every tick list when inverted', () => {
    const s = adjustLinearScaleAndMajorTicks(0, 30, true);
    expect(s.majorTicks[0]).toBe(30);
    expect(s.minorTicks?.[0]).toBe(27.5);
    expect(s.labelTicks).toEqual([30, 20, 10, 0]);
  });

  it('handles an empty or reversed range', () => {
    expect(adjustLinearScaleAndMajorTicks(5, 5).majorTicks).toEqual([5]);
    const s = adjustLinearScaleAndMajorTicks(30, 0);
    expect([s.min, s.max]).toEqual([0, 30]);
  });
});

describe('formatTicks', () => {
  it('compacts large scales to thousands when every label stays exact', () => {
    expect(formatTicks([0, 2500, 5000])).toEqual(['0', '2.5k', '5k']);
  });

  it('keeps full numbers when thousands would repeat a label', () => {
    expect(formatTicks([950, 975, 1000, 1025, 1050])).toEqual(['950', '975', '1000', '1025', '1050']);
  });

  it('gives small scales the decimals they need and trims float noise', () => {
    expect(formatTicks([0, 0.002, 0.004])).toEqual(['0', '0.002', '0.004']);
    expect(formatTicks([0.30000000000000004, 12])).toEqual(['0.3', '12']);
  });
});

describe('label step', () => {
  it('does not use 2.5 steps that add fractions to a whole-number scale', () => {
    const s = adjustLinearScaleAndMajorTicks(-5, 5);
    expect(s.labelTicks?.every(v => Number.isInteger(v))).toBe(true);
  });
});

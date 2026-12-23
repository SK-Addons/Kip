import { describe, expect, it } from 'vitest';
import { circularMean, circularMinMax, normalizeRadians } from './angle-statistics.util';

const rad = (degrees: number): number => degrees * Math.PI / 180;

describe('normalizeRadians', () => {
  it.each([
    [-90, 'direction', 270],
    [370, 'direction', 10],
    [360, 'direction', 0],
    [270, 'signed', -90],
    [180, 'signed', -180],
    [-190, 'signed', 170]
  ] as const)('%s° as %s is %s°', (angle, domain, expected) => {
    expect(normalizeRadians(rad(angle), domain)).toBeCloseTo(rad(expected));
  });
});

describe('circularMean', () => {
  it('averages across north', () => {
    expect(circularMean([rad(350), rad(20)])).toBeCloseTo(rad(5));
  });

  it('gives 0 without angles', () => {
    expect(circularMean([])).toBe(0);
  });
});

describe('circularMinMax', () => {
  it.each([
    ['on one side', [30, 10, 20], 10, 30],
    ['across north', [10, 350, 5], 350, 10],
    ['with a single angle', [42], 42, 42],
    ['with negative angles', [-10, 10], 350, 10]
  ])('gives the ends of the smallest arc %s', (_case, angles, min, max) => {
    const ends = circularMinMax(angles.map(rad));
    expect(ends.min).toBeCloseTo(rad(min));
    expect(ends.max).toBeCloseTo(rad(max));
  });

  it('gives 0 without angles', () => {
    expect(circularMinMax([])).toEqual({ min: 0, max: 0 });
  });
});

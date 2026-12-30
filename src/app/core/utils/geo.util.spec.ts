import { describe, expect, it } from 'vitest';
import { bearingBetween, distanceBetween } from './geo.util';

const at = (latitude: number, longitude: number) => ({ latitude, longitude });

describe('geo.util', () => {
  it.each([
    [at(0, 0), at(1, 0), 0], [at(0, 0), at(0, 1), 90], [at(1, 0), at(0, 0), 180], [at(0, 0), at(0, -1), 270],
    // Across the 180th meridian, the short way.
    [at(0, 179.5), at(0, -179.5), 90], [at(0, -179.5), at(0, 179.5), 270]
  ])('gives the bearing from %o to %o', (from, to, bearing) => {
    expect(bearingBetween(from, to)).toBeCloseTo(bearing, 6);
  });

  it('gives the distance: a minute of latitude is a nautical mile', () => {
    expect(distanceBetween(at(45, -73), at(45 + 1 / 60, -73))! / 1852).toBeCloseTo(1, 2);
    expect(distanceBetween(at(0, 179.5), at(0, -179.5))! / 1852).toBeCloseTo(60, 0);
    expect(distanceBetween(at(45, -73), at(45, -73))).toBe(0);
  });

  it('gives nothing without two positions', () => {
    expect(bearingBetween(undefined, at(1, 1))).toBeNull();
    expect(distanceBetween(at(1, 1), { latitude: 1 })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { angleTurn, interpolateAngle, normalizeAngle } from './angle.util';

describe('angle.util', () => {
  it('normalizes angles to 0-360', () => {
    expect(normalizeAngle(-10)).toBe(350);
    expect(normalizeAngle(370)).toBe(10);
    expect(normalizeAngle(360)).toBe(0);
  });

  it('turns the short way round', () => {
    expect(angleTurn(350, 10)).toBe(20);
    expect(angleTurn(10, 350)).toBe(-20);
    expect(angleTurn(90, 90)).toBe(0);
    expect(angleTurn(1090, 5)).toBe(-5);
  });

  it('interpolates angles the short way round', () => {
    const across = interpolateAngle(350, 10);
    expect(across(0.5)).toBeCloseTo(0);
    expect(across(1)).toBeCloseTo(10);
    const back = interpolateAngle(10, 350);
    expect(back(0.5)).toBeCloseTo(0);
    expect(interpolateAngle(0, 90)(0.5)).toBeCloseTo(45);
  });
});

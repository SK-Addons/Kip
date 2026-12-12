import { describe, expect, it, vi } from 'vitest';
import { angleTurn, interpolateAngle, interpolateValue, normalizeAngle, tweenValue } from './widget-tween.util';

describe('widget-tween.util', () => {
  it('normalizes angles to 0-360', () => {
    expect(normalizeAngle(-10)).toBe(350);
    expect(normalizeAngle(370)).toBe(10);
    expect(normalizeAngle(360)).toBe(0);
  });

  it('interpolates angles the short way round', () => {
    const across = interpolateAngle(350, 10);
    expect(across(0.5)).toBeCloseTo(0);
    expect(across(1)).toBeCloseTo(10);
    const back = interpolateAngle(10, 350);
    expect(back(0.5)).toBeCloseTo(0);
    expect(interpolateAngle(0, 90)(0.5)).toBeCloseTo(45);
  });

  it('interpolates numbers', () => {
    expect(interpolateValue(0, 10)(0.25)).toBe(2.5);
  });

  it('renders the end value at once when the duration is 0', () => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const render = vi.fn();
    tweenValue(el, 'value', interpolateValue(0, 10), 0, render);
    expect(render).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledWith(10);
  });
});

describe('angleTurn', () => {
  it('turns the short way round', () => {
    expect(angleTurn(350, 10)).toBe(20);
    expect(angleTurn(10, 350)).toBe(-20);
    expect(angleTurn(90, 90)).toBe(0);
  });
});

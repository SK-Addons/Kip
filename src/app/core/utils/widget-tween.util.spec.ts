import { describe, expect, it, vi } from 'vitest';
import { interpolateValue, tweenValue } from './widget-tween.util';

describe('widget-tween.util', () => {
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

import { describe, expect, it } from 'vitest';
import { formatFixed } from './number-format.util';

describe('formatFixed', () => {
  it('pads the integer part to the minimum digits', () => {
    expect(formatFixed(7, 3, 0)).toBe('007');
    expect(formatFixed(297, 3, 0)).toBe('297');
    expect(formatFixed(1234, 2, 0)).toBe('1234');
  });

  it('keeps the decimals', () => {
    expect(formatFixed(2.345, 2, 1)).toBe('02.3');
    expect(formatFixed(8, 1, 2)).toBe('8.00');
  });

  it('keeps the sign outside the padding', () => {
    expect(formatFixed(-2.5, 2, 1)).toBe('-02.5');
    expect(formatFixed(-0.01, 1, 0)).toBe('0');
  });
});

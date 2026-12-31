import { describe, expect, it } from 'vitest';
import { formatNumber, formatPower } from './number-format.util';

describe('formatNumber', () => {
  /** As the language of the machine that runs the tests writes it. */
  const local = (value: number, options: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat(undefined, options).format(value);

  it('writes a number as the language of the browser does, with all its decimals', () => {
    expect(formatNumber(1234.5, 1)).toBe(local(1234.5));
    expect(formatNumber(12, 2)).toBe(local(12, { minimumFractionDigits: 2 }));
  });

  it('fills the integer digits with zeros, without a separator among them', () => {
    expect(formatNumber(7, 0, { integers: 3 })).toBe('007');
    expect(formatNumber(7, 0, { integers: 5 })).toBe('00007');
  });

  it('leaves out the zeros that end the decimals when asked', () => {
    expect(formatNumber(12, 2, { trim: true })).toBe('12');
    expect(formatNumber(12.5, 2, { trim: true })).toBe(local(12.5));
  });

  it('puts a plus sign before a number above zero when asked, and never a sign before zero', () => {
    expect(formatNumber(18, 0, { signed: true })).toBe('+18');
    expect(formatNumber(0.04, 1, { signed: true })).toBe(local(0, { minimumFractionDigits: 1 }));
    expect(formatNumber(-0.04, 1)).toBe(local(0, { minimumFractionDigits: 1 }));
    expect(formatNumber(-5, 0)).toBe('-5');
  });
});

describe('formatPower', () => {
  it('goes to kilowatts from 1000 W, whichever way the power goes', () => {
    expect(formatPower(999.4)).toEqual(['999', 'W']);
    expect(formatPower(999.6)).toEqual([formatNumber(1, 2), 'kW']);
    expect(formatPower(-3240)).toEqual([formatNumber(-3.24, 2), 'kW']);
    expect(formatPower(null)).toEqual(['--', 'W']);
  });
});

/**
 * Formats a number with a fixed count of decimals and at least `minIntDigits` integer digits,
 * zero-padded like the gauges' value display (the widgets' numInt / numDecimal options):
 * formatFixed(7, 3, 0) -> "007", formatFixed(-2.5, 2, 1) -> "-02.5".
 */
export function formatFixed(value: number, minIntDigits = 1, decimals = 0): string {
  const fixed = Math.abs(value).toFixed(Math.max(0, decimals));
  const [int, frac] = fixed.split('.');
  const padded = int.padStart(Math.max(1, minIntDigits), '0');
  const sign = value < 0 && Number(fixed) !== 0 ? '-' : '';
  return sign + padded + (frac !== undefined ? '.' + frac : '');
}

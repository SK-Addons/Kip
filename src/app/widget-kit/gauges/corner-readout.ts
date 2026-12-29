import { formatNumber } from '../../core/utils/number-format.util';
import { textWidthEm, unitWidthEm } from '../../core/utils/widget-text.util';

/**
 * Corner readouts of the steering dials (Wind Steer, Racesteer): a small label above a value and
 * its unit, pinned to a tile corner and sized to fill the room the dial leaves there. Sizes are in
 * value font sizes (em); see _corner-readout.scss for the matching styles.
 */

/** Corner readout height in value font sizes: label 0.42, then the value line, with a 0.07 gap. */
export const CORNER_HEIGHT_EM = 0.42 + 1 + 0.07;

/**
 * The value as shown, with every digit as 8 ('12.3' -> '88.8'). Sizing reads this rather than the
 * value, so it only reruns when the digit pattern changes, and the size doesn't jump with values.
 */
export function digitMask(value: number | null, decimals: number): string {
  return formatNumber(value ?? 0, decimals).replace(/\d/g, '8');
}

/**
 * Width of a corner readout in value font sizes: the wider of the label and the value line
 * (value, then its unit symbol).
 *
 * @param label Label text, drawn bold at 0.42em.
 * @param mask Value text as from digitMask().
 * @param unit Unit symbol, in the shared symbol style; empty for none.
 */
export function cornerWidthEm(label: string, mask: string, unit: string): number {
  return Math.max(textWidthEm(label, 'bold') * 0.42,
    textWidthEm(mask, 'bold') + unitWidthEm(unit));
}

/**
 * Largest font size (px, floored) from 0 to `max` for which `fits` holds, by binary search.
 * `fits` must hold for every size below one that fits.
 */
export function largestFit(max: number, fits: (size: number) => boolean): number {
  let lo = 0, hi = max;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid; else hi = mid;
  }
  return Math.floor(lo);
}

import { formatNumber } from '../text/number-format.util';
import { fontsVersion, readingPattern, textWidthEm, unitWidthEm } from '../text/text.util';

/**
 * Corner readouts of the steering dials (Wind Steer, Racesteer): a small label above a value and
 * its unit, pinned to a tile corner and sized to fill the room the dial leaves there. Sizes are in
 * value font sizes (em); see `<corner-readout>` for the matching styles.
 */

/** A corner of the tile. */
export type CornerPlace = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
export const CORNER_PLACES: readonly CornerPlace[] = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];

/** How large the user wants a corner readout: a share of the room in its corner. */
export type CornerSize = 'small' | 'medium' | 'large';
const SIZE_SHARE: Record<CornerSize, number> = { small: 0.7, medium: 0.85, large: 1 };

/** Corner readout height in value font sizes: label 0.42, then the value line, with a 0.07 gap. */
export const CORNER_HEIGHT_EM = 0.42 + 1 + 0.07;
/** What the small line under the value adds to it: the line, 0.32, and the gap. */
export const CORNER_DETAIL_EM = 0.32 + 0.07;

/**
 * The value as shown, with every digit as 8 ('12.3' -> '88.8'). Sizing reads this rather than the
 * value, so it only reruns when the digit pattern changes, and the size doesn't jump with values.
 */
export function digitMask(value: number | null, decimals: number): string {
  return readingPattern(formatNumber(value ?? 0, decimals));
}

/**
 * Width of the value line of a corner readout (value, then its unit symbol) in value font sizes. Labels are shorter.
 *
 * @param mask Value text as from digitMask().
 * @param unit Unit symbol, in the shared symbol style; empty for none.
 */
function valueWidthEm(mask: string, unit: string): number {
  return textWidthEm(mask, 'bold') + unitWidthEm(unit);
}

/**
 * Width, in value font sizes, of the usual value that the corners are sized for: two digits and a decimal, in knots.
 * The room of a corner is worked out from it and not from its value, so that labels do not change with the values.
 */
export function cornerReferenceEm(): number {
  fontsVersion();
  return valueWidthEm(digitMask(88.8, 1), 'kn');
}

/**
 * Font sizes (px) of a corner readout: `reference`, which its label and its height follow, and the one of its value,
 * smaller only when the value is too long for the corner.
 *
 * @param room Font size of the largest usual value (`cornerReferenceEm()`) that fits in the corner.
 * @param size The size the user chose.
 * @param mask Value text as from digitMask().
 * @param unit Unit symbol; empty for none.
 * @example cornerTextSizes(40, 'large', '888.8', 'kn') // { reference: 40, value: 33 }
 */
export function cornerTextSizes(room: number, size: CornerSize, mask: string, unit: string): { reference: number; value: number } {
  const reference = room * SIZE_SHARE[size];
  const largest = room * cornerReferenceEm() / valueWidthEm(mask, unit);
  return { reference, value: Math.min(reference, largest) };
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

import type { NumberOption } from '../../core/widget/widget-options';

// Options that several widgets have, ready to put in their `OPTIONS` where they belong. A widget changes one by spreading it.

/**
 * The decimal places of the widget's value, 0 to 5, at its key `numDecimal`.
 *
 * @example { ...DECIMAL_PLACES, wide: true }
 */
export const DECIMAL_PLACES: NumberOption<{ numDecimal: number }> = {
  kind: 'number', key: 'numDecimal', label: 'Decimal Places', min: 0, max: 5, required: true
};

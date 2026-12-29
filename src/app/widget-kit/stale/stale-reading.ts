import type { IPathStaleness } from '../../core/data/data.service';
import type { Reading } from '../../core/widget/widget-reading';

/** What `[kipStale]` and the helpers accept: a reading, an update's staleness, or a plain flag. */
export type StaleInput = Pick<Reading<unknown>, 'staleness' | 'received'> | IPathStaleness | boolean | null | undefined;

/**
 * Whether a reading is stale.
 *
 * @param input A reading, an update's staleness, a flag, or nothing.
 * @returns True when Signal K declared it stale.
 * @example isStale(update.staleness)
 */
export function isStale(input: StaleInput): boolean {
  if (!input || typeof input === 'boolean') return !!input;
  return 'staleness' in input ? input.staleness.stale : input.stale;
}

/**
 * Whether a reading's path sent nothing yet: it says nothing of the age of the data around it.
 *
 * @param input A reading, an update's staleness, a flag, or nothing.
 * @returns True for a reading not received; false for the rest, which do not say.
 * @example isEmpty(NO_READING) // true
 */
export function isEmpty(input: StaleInput): boolean {
  return !!input && typeof input === 'object' && 'received' in input && !input.received;
}

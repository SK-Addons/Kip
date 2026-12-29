import type { IPathStaleness } from '../../core/data/data.service';
import type { Reading } from '../../core/widget/widget-reading';

/** What `[kipStale]` and the helpers accept: a reading, an update's staleness, or a plain flag. */
export type StaleInput = Pick<Reading<unknown>, 'staleness' | 'received'> | IPathStaleness | boolean | null | undefined;

/** Staleness per reading key, holding only the stale ones: `undefined` when all are fresh. */
export type StaleByKey = Readonly<Partial<Record<string, IPathStaleness>>>;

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

/**
 * Records one reading's staleness in a per-key map, for a widget that keeps a snapshot per device.
 * Fresh readings are left out, so a device with nothing stale has no map.
 *
 * @param map The current map (kept as is when nothing changes).
 * @param key The reading's key, e.g. `voltage`.
 * @param staleness The update's staleness.
 * @returns The same map when nothing changed, else a new one; `undefined` when nothing is stale.
 * @example battery.stale = withStaleness(battery.stale, 'voltage', update.staleness);
 */
export function withStaleness(map: StaleByKey | undefined, key: string, staleness: IPathStaleness): StaleByKey | undefined {
  const current = map?.[key];
  if (!staleness.stale) {
    if (!current) return map;
    const rest: Partial<Record<string, IPathStaleness>> = { ...map };
    delete rest[key];
    return Object.keys(rest).length ? rest : undefined;
  }
  if (current && current.since?.getTime() === staleness.since?.getTime()) return map;
  return { ...map, [key]: staleness };
}

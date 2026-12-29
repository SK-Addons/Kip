import type { IPathStaleness, IPathUpdate } from '../../core/data/data.service';
import type { Reading } from '../../core/widget/widget-reading';

/** What `[kipStale]` and the helpers accept: a reading, an update's staleness, or a plain flag. */
export type StaleInput = Pick<Reading<unknown>, 'staleness'> | IPathStaleness | boolean | null | undefined;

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
 * The value to show for an update: the last good value while Signal K declares the path stale
 * (to show under the mask of `[kipStale]`), else the current value, `null` when the sensor has no reading.
 *
 * @param update The path update.
 * @returns The value, unchanged and in the update's unit.
 * @example const value = shownValue(update); // with [kipStale]="update.staleness" on its element
 */
export function shownValue(update: IPathUpdate): unknown {
  return update.staleness.stale ? update.staleness.lastValue : update.data.value;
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

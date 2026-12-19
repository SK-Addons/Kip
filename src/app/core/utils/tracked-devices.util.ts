import type { ElectricalTrackedDevice } from '../interfaces/widgets-interface';

/** KIP 4.8 keyed a device by id and source: `<id>||<source>`. */
const SOURCE_KEY_SEPARATOR = '||';

/** Widget config keys of the device widgets: each holds a device selection and, for some, groups. */
const DEVICE_FAMILY_KEYS = ['bms', 'solarCharger', 'charger', 'inverter', 'alternator', 'ac', 'engine', 'tank'] as const;

/**
 * The device id of a saved device reference: an id, or a KIP 4.8 `<id>||<source>` key.
 *
 * @param value A device id or KIP 4.8 key.
 * @returns The trimmed id, or null when there is none.
 *
 * @example
 * deviceIdOf('mppt1||n2k.42') // 'mppt1'
 */
export function deviceIdOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const separator = value.indexOf(SOURCE_KEY_SEPARATOR);
  const id = (separator === -1 ? value : value.slice(0, separator)).trim();
  return id || null;
}

/**
 * A device group's `memberIds` in the current form: device ids, without KIP 4.8 `||<source>` suffixes
 * and duplicates, in their saved order.
 *
 * @param value The saved `memberIds`.
 * @returns The member device ids.
 *
 * @example
 * normalizeMemberIds(['mppt1||a', 'mppt1||b', 'mppt2']) // ['mppt1', 'mppt2']
 */
export function normalizeMemberIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  for (const item of value) {
    const id = deviceIdOf(item);
    if (id) ids.add(id);
  }
  return [...ids];
}

/**
 * The ids of a device widget's saved `trackedDevices`, sorted, whatever form they were saved in
 * (plain ids, `{ id }`, or KIP 4.8 `{ id, source, key }` with one entry per source).
 *
 * @param value The saved `trackedDevices`.
 * @returns The selected device ids; empty (show every device) when there is none.
 *
 * @example
 * trackedDeviceIds([{ id: 'mppt1', source: 'a', key: 'mppt1||a' }, { id: 'mppt1', source: 'b', key: 'mppt1||b' }]) // ['mppt1']
 */
export function trackedDeviceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.map(item => item && typeof item === 'object' ? (item as { id?: unknown }).id : item);
  return normalizeMemberIds(ids).sort((left, right) => left.localeCompare(right));
}

/**
 * A device widget's `trackedDevices` in the current form: one `{ id }` per device, sorted.
 *
 * @param value The saved `trackedDevices`.
 * @returns The selected devices; empty (show every device) when there is none.
 *
 * @example
 * normalizeTrackedDevices([{ id: 'mppt1', source: 'a', key: 'mppt1||a' }]) // [{ id: 'mppt1' }]
 */
export function normalizeTrackedDevices(value: unknown): ElectricalTrackedDevice[] {
  return trackedDeviceIds(value).map(id => ({ id }));
}

/**
 * Puts a widget config's device selections in the current form, in place: every device family's
 * `trackedDevices` and its groups' `memberIds`. Other config is left as it is.
 *
 * @param config A widget config, possibly saved by KIP 4.8.
 *
 * @example
 * normalizeDeviceSelections(cfg); // cfg.charger.trackedDevices: [{ id: 'mppt1' }]
 */
export function normalizeDeviceSelections(config: unknown): void {
  if (!config || typeof config !== 'object') return;
  const record = config as Record<string, unknown>;
  for (const key of DEVICE_FAMILY_KEYS) {
    const family = record[key] as { trackedDevices?: unknown; groups?: unknown } | undefined;
    if (!family || typeof family !== 'object') continue;
    if (Array.isArray(family.trackedDevices)) family.trackedDevices = normalizeTrackedDevices(family.trackedDevices);
    if (Array.isArray(family.groups)) {
      for (const group of family.groups as { memberIds?: unknown }[]) {
        if (group && Array.isArray(group.memberIds)) group.memberIds = normalizeMemberIds(group.memberIds);
      }
    }
  }
}

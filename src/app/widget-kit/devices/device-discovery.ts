import type { PathDescription } from '../../core/widget/widget-paths';

/** The `PATHS` key under which a device widget declares its discovery path. */
export const DEVICE_PATHS_KEY = 'devices';

/**
 * The description of a device widget's discovery path: a wildcard on the family root, observed
 * through `WidgetDataDirective` like any path. Fixed (not shown in the options dialog, not saved), and of
 * no single type, so it never becomes an automatic history series. Its `sampleTime` is the window
 * the directive samples each device path by: at most one update per path per window.
 *
 * @param rootPattern The family root with a wildcard, e.g. `self.propulsion.*`.
 * @param description What the widget discovers there, e.g. 'Engines'.
 * @param sampleTime Sample window in ms; 500 by default.
 * @returns The path to put in `PATHS[DEVICE_PATHS_KEY]`.
 *
 * @example
 * export const PATHS = { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.tanks.*', 'Tanks') } satisfies WidgetPaths;
 */
export function deviceDiscoveryPath(rootPattern: string, description: string, sampleTime = 500): PathDescription {
  return { description, pathType: null, path: rootPattern, source: 'default', sampleTime };
}

/**
 * Whether a device widget shows a device: an empty selection shows every discovered device.
 *
 * @param trackedIds The ids of the selected devices (`trackedDevices`), empty for "show all".
 * @param id The device id under the family root.
 * @returns True when the selection is empty or names the device.
 *
 * @example
 * isDeviceShown([], 'port') // true
 * isDeviceShown(['main'], 'port') // false
 */
export function isDeviceShown(trackedIds: readonly string[], id: string): boolean {
  return !trackedIds.length || trackedIds.includes(id);
}

/**
 * Equality for a computed list of device snapshots: the same snapshots in the same order. An update
 * of a device the widget does not show then leaves its view as it is.
 *
 * @param a The previous list.
 * @param b The next list.
 * @returns True when both hold the same objects in the same order.
 *
 * @example
 * visibleChargers = computed(() => ids().map(id => map()[id]), { equal: sameItems });
 */
export function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

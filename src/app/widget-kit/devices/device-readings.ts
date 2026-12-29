import { computed, effect, inject, signal, untracked, type Signal, type WritableSignal } from '@angular/core';
import type { IPathUpdate } from '../../core/data/data.service';
import { type IUnitDefaults, UnitsService } from '../../core/data/units.service';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { combine, firstLive, hasSent, type Reading, readingOf, shownValue } from '../../core/widget/widget-reading';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { DEVICE_PATHS_KEY, isDeviceShown, sameItems } from './device-discovery';

/** One thing a device widget shows of each device. */
export interface DeviceMetric {
  /** Its path under the device (`output.voltage`). Of several, the first with a value of its type now gives the reading. */
  path: string | readonly string[];
  /** What it holds; a number when absent. A `flag` is a boolean, also sent as 1 / 0 or 'on' / 'off'. */
  type?: 'number' | 'text' | 'flag';
  /** The unit of a number, as a KIP unit key (`V`); a function works it out from the units the user chose in KIP. */
  unit?: string | ((userUnits: IUnitDefaults) => string);
  /** In place of `unit`: the unit the user chose for this kind of value (`Temperature`), whatever it is. */
  userUnit?: string;
  /** It does not change (a name, a rating): its staleness does not count for the widget. */
  descriptive?: true;
}

/** What a device widget shows of each device, by the names it gives them. */
export type DeviceMetrics = Readonly<Record<string, DeviceMetric>>;

type MetricValue<M extends DeviceMetric> = M extends { type: 'text' } ? string : M extends { type: 'flag' } ? boolean : number;

/** A device: its id under the family root, and the reading of each metric. */
export type Device<M extends DeviceMetrics> = { readonly id: string } & { readonly [K in keyof M]: Reading<MetricValue<M[K]>> };

/** The latest update of each path of a device that the widget reads, and the device they make. */
interface DeviceEntry<M extends DeviceMetrics> {
  updates: ReadonlyMap<string, WritableSignal<IPathUpdate | null>>;
  device: Signal<Device<M>>;
}

/**
 * The devices a widget shows, each with its readings: finds them under the discovery path, follows the
 * selection, and gives each metric in its unit, with its zone state and staleness. To call in a field of
 * the component. A device is there once one of its metrics is; a device none of whose readings changed
 * is the same object.
 *
 * @param paths The widget's `PATHS`, with its discovery path (`deviceDiscoveryPath()`).
 * @param metrics What the widget shows of each device: only that is read.
 * @param selectedIds The ids of the selected devices; empty shows every one, `null` none.
 * @param options `idParts`: how many path segments make a device id; 2 for `fuel.0`, 1 by default. `key`: the
 * key of the discovery path in `PATHS`, for a widget that has another one beside its devices.
 * @returns The devices shown, sorted by id, numbers as numbers.
 *
 * @example
 * const METRICS = { voltage: { path: ['output.voltage', 'voltage'], unit: 'V' }, stage: { path: 'chargingMode', type: 'text' } } satisfies DeviceMetrics;
 * protected readonly chargers = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().charger.trackedDevices));
 * // chargers()[0].voltage.value
 */
export function deviceReadings<M extends DeviceMetrics>(
  paths: WidgetPaths, metrics: M, selectedIds: () => readonly string[] | null,
  { idParts = 1, key = DEVICE_PATHS_KEY } = {}
): Signal<readonly Device<M>[]> {
  const streams = inject(WidgetDataDirective);
  const units = inject(UnitsService);
  const { options } = inject(WidgetRuntimeDirective);
  const root = (paths[key].path ?? '').replace(/\*$/, '');
  const ignoreZones = computed(() => !!options()?.ignoreZones);
  const selected = computed(selectedIds, { equal: (a, b) => a === b || (!!a && !!b && sameItems(a, b)) });
  const entries = signal<ReadonlyMap<string, DeviceEntry<M>>>(new Map());

  /** Per path read: whether its staleness counts. */
  const counts = new Map<string, boolean>();
  for (const metric of Object.values(metrics)) {
    for (const path of pathsOf(metric)) counts.set(path, counts.get(path) || !metric.descriptive);
  }

  const createEntry = (id: string): DeviceEntry<M> => {
    const updates = new Map([...counts.keys()].map(path => [path, signal<IPathUpdate | null>(null)]));
    const readings = Object.entries(metrics).map(([name, metric]) =>
      [name, metricReading(metric, pathsOf(metric).map(path => updates.get(path)!), units, ignoreZones)] as const);
    return {
      updates,
      device: computed(() => ({ id, ...Object.fromEntries(readings.map(([name, reading]) => [name, reading()])) }) as Device<M>)
    };
  };

  const take = (path: string, update: IPathUpdate, ids: readonly string[] | null): boolean => {
    if (!path.startsWith(root)) return false;
    const segments = path.slice(root.length).split('.');
    const id = segments.slice(0, idParts).join('.');
    const metricPath = segments.slice(idParts).join('.');
    const count = counts.get(metricPath);
    if (count === undefined) return false;
    let entry = entries().get(id);
    if (!entry) {
      entry = createEntry(id);
      entries.set(new Map(entries()).set(id, entry));
    }
    entry.updates.get(metricPath)?.set(update);
    // With a selection, a device it does not name is kept but not shown. Metadata alone is no data to go stale.
    return count && hasSent(update) && !!ids && isDeviceShown(ids, id);
  };

  // Observing again with another selection keeps the subscription, and counts the staleness again.
  effect(() => {
    const ids = selected();
    untracked(() => streams.observe(key, (update, path) => take(path, update, ids)));
  });

  return computed(() => {
    const found = entries();
    const chosen = selected();
    if (!chosen) return [];
    const ids = [...(chosen.length ? chosen : found.keys())].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return ids.flatMap(id => found.get(id)?.device() ?? []);
  }, { equal: sameItems });
}

function pathsOf({ path }: DeviceMetric): readonly string[] {
  return typeof path === 'string' ? [path] : path;
}

/**
 * The power worked out from a voltage and a current.
 *
 * @param voltage In volts.
 * @param current In amperes.
 * @returns A reading in watts.
 * @example powerFrom(c.voltage, c.current)
 */
export function powerFrom(voltage: Reading<number>, current: Reading<number>): Reading<number> {
  return combine([voltage, current], (volts, amps) => volts * amps, 'W');
}

/**
 * The power of a device or of one of its lines: the one it sends, else the one its voltage and current give.
 *
 * @param device Its readings; without `power` for a device that never sends one.
 * @returns A reading in watts, received once the device sends what gives its power.
 * @example powerOf(charger)
 */
export function powerOf({ voltage, current, power }: { voltage: Reading<number>; current: Reading<number>; power?: Reading<number> }): Reading<number> {
  const workedOut = { ...powerFrom(voltage, current), received: voltage.received && current.received };
  return power?.received ? firstLive(power, workedOut) : workedOut;
}

/** The reading of a metric, from the latest update of each of its paths. */
function metricReading(metric: DeviceMetric, updates: readonly Signal<IPathUpdate | null>[], units: UnitsService, ignoreZones: Signal<boolean>): Signal<Reading<unknown>> {
  const isNumber = !metric.type || metric.type === 'number';
  const unit = computed(() => {
    if (!isNumber) return null;
    if (typeof metric.unit === 'function') return metric.unit(units.getDefaults());
    return metric.unit ?? (metric.userUnit ? units.getDefaults()[metric.userUnit] : null);
  });
  const update = computed(() => {
    const received = updates.map(latest => latest()).filter(latest => latest !== null);
    const withValue = received.filter(latest => parsed(shownValue(latest), metric.type) !== null);
    return withValue.find(({ staleness }) => !staleness.stale) ?? withValue[0] ?? received[0] ?? null;
  });
  const toValue = (value: unknown) => {
    const typed = parsed(value, metric.type);
    const to = unit();
    return typeof typed === 'number' && to ? units.convertToUnit(to, typed) : typed;
  };
  return readingOf({ latest: update, unit, ignoreZones, toValue }, units);
}

const FLAGS: ReadonlyMap<string, boolean> = new Map([['true', true], ['1', true], ['on', true], ['false', false], ['0', false], ['off', false]]);

/** A value as its metric's type; null when it is not one. */
function parsed(value: unknown, type: DeviceMetric['type']): number | string | boolean | null {
  switch (type) {
    case 'text': return (typeof value === 'string' && value.trim()) || null;
    case 'flag': return FLAGS.get(String(value).trim().toLowerCase()) ?? null;
    default: {
      if (value == null || value === '' || typeof value === 'boolean') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
  }
}

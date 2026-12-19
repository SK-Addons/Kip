import type { UnitsService } from '../../core/services/units.service';
import type { ITheme } from '../../core/services/app-service';
import type { ISkZone, TState } from '../../core/interfaces/signalk-interfaces';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { type ElectricalBand, positiveOrNull, titleCase } from './electrical-format';
import type { PathMetaLookup } from './path-meta-store';

/**
 * Signal K metadata for the electrical widgets: display ranges (ratings and limits), display names
 * and zone bands. Reads the metadata the widget received with its path updates, in place (no copy);
 * Signal K replaces a path's metadata object when it changes, so the zone bands are cached until
 * the zones, the scale, the theme or the zone setting change.
 */
export class ElectricalMeta {
  private readonly bandCache = new Map<string, { zones: ISkZone[]; unit: string; max: number; theme: ITheme; bands: ElectricalBand[] }>();

  constructor(private readonly metaOf: PathMetaLookup, private readonly units: UnitsService) {}

  /** Upper end of the display range set in Signal K on a path; null when none is set. */
  public scaleUpper(path: string | null | undefined): number | null {
    return path ? positiveOrNull(this.metaOf(path)?.displayScale?.upper) : null;
  }

  /**
   * The display range set in Signal K on a path (`displayScale` lower / upper, SI), converted to
   * `unit` (a KIP unit key: 'bar', 'celsius', 'rpm', 'V'...); the lower end defaults to 0. Null when
   * no upper end is set, a value does not convert, or the range is empty.
   */
  public scaleRange(path: string | null | undefined, unit: string): { min: number; max: number } | null {
    const scale = path ? this.metaOf(path)?.displayScale : null;
    if (!scale || scale.upper == null) return null;
    const max = this.units.convertToUnit(unit, scale.upper);
    const min = scale.lower == null ? 0 : this.units.convertToUnit(unit, scale.lower);
    return max != null && min != null && max > min ? { min, max } : null;
  }

  /** The display name set in Signal K on a path, trimmed; empty when none is set. */
  public displayName(path: string | null | undefined): string {
    return (path ? this.metaOf(path)?.displayName?.trim() : '') || '';
  }

  /** A device's name: the display name set in Signal K on `path`, then the name it publishes, then its id. */
  public deviceName(path: string | null | undefined, name: string | null | undefined, id: string): string {
    return this.displayName(path) || name || titleCase(id);
  }

  /**
   * The zones set in Signal K on a path, as bands on a bar from 0 to `max`, with `max` and the
   * zones in `unit` (a KIP unit key; 'A' for the current paths of the electrical widgets).
   */
  public zoneBands(path: string | null | undefined, max: number, theme: ITheme | null, ignoreZones: boolean, unit = 'A'): ElectricalBand[] {
    if (!path || !theme || ignoreZones) return [];
    const zones = this.metaOf(path)?.zones;
    if (!Array.isArray(zones) || !zones.length) return [];
    const cached = this.bandCache.get(path);
    if (cached && cached.zones === zones && cached.unit === unit && cached.max === max && cached.theme === theme) return cached.bands;

    const pct = (v: number) => Math.min(100, Math.max(0, v / max * 100));
    const bands = getHighlights(zones, theme, unit, this.units, 0, max)
      .map(h => ({ left: pct(h.from), width: pct(h.to) - pct(h.from), color: h.color }))
      .filter(b => b.width > 0);
    this.bandCache.set(path, { zones, unit, max, theme, bands });
    return bands;
  }
}

/** One Signal K reading as received, kept under its own key. */
export interface RawReading {
  value: number | string | boolean | null;
  state: TState | null;
  path: string;
  /** Set by `ValueAliases.store()`: this key has had a value, so it keeps its field while it has none now. */
  hadValue?: boolean;
}

export type RawReadings = Record<string, RawReading | undefined>;

/**
 * Display fields that Signal K may publish under several keys (an inverter's output as `acout.*` or
 * `ac.*`, an AC line's voltage as `lineNeutralVoltage` or `voltage`). Each field lists its keys in
 * order of preference; readings are kept per key, so one key never overwrites another whatever order
 * they arrive in, and the field reads from the first key that has a value. A key that has had a value
 * keeps the field when its value goes to null: the field shows no reading rather than another key's
 * older value.
 */
export class ValueAliases<F extends string> {
  private readonly fieldByKey = new Map<string, F>();

  constructor(private readonly keysByField: Record<F, readonly string[]>) {
    for (const field of Object.keys(keysByField) as F[]) {
      for (const key of keysByField[field]) this.fieldByKey.set(key, field);
    }
  }

  /** The display field a Signal K key fills; undefined when the key is not used. */
  public fieldOf(key: string): F | undefined {
    return this.fieldByKey.get(key);
  }

  /** Stores a reading under its key (and marks it `hadValue`); false when it is the same as the one stored. */
  public store(readings: RawReadings, key: string, reading: RawReading): boolean {
    const prev = readings[key];
    if (prev && Object.is(prev.value, reading.value) && Object.is(prev.state, reading.state) && prev.path === reading.path) return false;
    reading.hadValue = reading.value != null || prev?.hadValue === true;
    readings[key] = reading;
    return true;
  }

  /**
   * The field's reading: from the first of its keys that has, or has had, a value (its value may be
   * null now: no reading), else the first key received; null when none of its keys was received.
   */
  public resolve(readings: RawReadings, field: F): RawReading | null {
    let fallback: RawReading | null = null;
    for (const key of this.keysByField[field]) {
      const reading = readings[key];
      if (!reading) continue;
      if (reading.value != null || reading.hadValue) return reading;
      fallback ??= reading;
    }
    return fallback;
  }
}

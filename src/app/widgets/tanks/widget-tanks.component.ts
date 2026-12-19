import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import type { IPathUpdate } from '../../core/services/data.service';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { UnitsService } from '../../core/services/units.service';
import { IWidgetSvcConfig, TankLayout } from '../../core/interfaces/widgets-interface';
import { TState } from '../../core/interfaces/signalk-interfaces';
import { resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { IControlColors, controlColors } from '../../widget-kit/controls/control-colors';
import { clamp01, formatNumber } from '../../widget-kit/devices/electrical-format';
import { ElectricalMeta } from '../../widget-kit/devices/electrical-meta';
import { PathMetaStore } from '../../widget-kit/devices/path-meta-store';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath, isDeviceShown } from '../../widget-kit/devices/device-discovery';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { shownValue, withStaleness } from '../../widget-kit/stale/stale-reading';
import type { ITheme } from '../../core/services/app-service';
import type { TankSnapshot, TankView } from './widget-tanks.types';

/**
 * Tank levels (Signal K `tanks.<type>.<id>`) as tank-gauge columns or rows: percentage, name and
 * volume, coloured by tank type (KIP palette). A level in a zone takes the zone colour, as in KIP.
 */
@Component({
  selector: 'widget-tanks',
  templateUrl: './widget-tanks.component.html',
  styleUrl: './widget-tanks.component.scss',
  imports: [WidgetLayoutComponent, NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective]
})
export class WidgetTanksComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private static readonly ROOT_PATTERN = 'self.tanks.*';

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath(WidgetTanksComponent.ROOT_PATTERN, 'Tanks') },
    ignoreZones: false,
    tankLayout: 'columns',
    tank: {
      trackedDevices: []
    }
  };

  /**
   * Display order, names and KIP palette colour for the Signal K tank types; unknown types sort
   * last under their own name, in the contrast colour.
   */
  private static readonly TYPES: Record<string, { label: string; color: string; order: number }> = {
    fuel: { label: 'Fuel', color: 'yellow', order: 0 },
    freshWater: { label: 'Water', color: 'blue', order: 1 },
    wasteWater: { label: 'Grey', color: 'grey', order: 2 },
    blackWater: { label: 'Black', color: 'purple', order: 3 },
    lubrication: { label: 'Oil', color: 'orange', order: 4 },
    gas: { label: 'Gas', color: 'pink', order: 5 },
    liveWell: { label: 'Live well', color: 'green', order: 6 },
    baitWell: { label: 'Bait well', color: 'green', order: 7 },
    ballast: { label: 'Ballast', color: 'grey', order: 8 },
  };

  /** Live tank readings applyValue reads: their staleness counts for the widget. */
  private static readonly READING_KEYS: ReadonlySet<string> = new Set(['currentLevel', 'currentVolume']);
  /** Descriptive tank values applyValue reads, often sent once: applied, but their staleness does not count. */
  private static readonly DESCRIPTIVE_KEYS: ReadonlySet<string> = new Set(['name', 'capacity']);

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetDataDirective);
  private readonly units = inject(UnitsService);
  /** Signal K metadata of the tank paths, as their updates deliver it. */
  private readonly pathMeta = new PathMetaStore();
  private readonly meta = new ElectricalMeta(this.pathMeta.get, this.units);

  /** Bumped when Signal K metadata changes on a tank's level: recomputes the views. */
  private readonly metaRevision = signal(0);

  protected readonly discoveredIds = signal<string[]>([]);
  protected readonly trackedIds = signal<string[]>([]);
  protected readonly tanks = signal<Record<string, TankSnapshot>>({});

  protected readonly visibleIds = computed(() => {
    const tracked = this.trackedIds();
    return tracked.length ? tracked : this.discoveredIds();
  });
  protected readonly layout = computed<TankLayout>(() => this.runtime.options()?.tankLayout === 'rows' ? 'rows' : 'columns');
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  /** Palette colours per tank type (unknown types: contrast), resolved once per theme. */
  private readonly typeColors = computed(() => {
    const theme = this.theme();
    const byType = new Map<string, IControlColors>();
    return (type: string): IControlColors => {
      let colors = byType.get(type);
      if (!colors) {
        colors = controlColors(WidgetTanksComponent.TYPES[type]?.color ?? 'contrast', theme);
        byType.set(type, colors);
      }
      return colors;
    };
  });
  protected readonly percentUnit = computed(() => this.units.getSymbol('percent'));

  protected readonly views = computed<TankView[]>(() => {
    this.metaRevision();
    const theme = this.theme();
    const map = this.tanks();
    const tanks = this.visibleIds().map(id => map[id]).filter((t): t is TankSnapshot => !!t && WidgetTanksComponent.hasLevel(t));
    const perType = new Map<string, number>();
    tanks.forEach(t => perType.set(t.type, (perType.get(t.type) ?? 0) + 1));
    // Volume unit once per recompute: the user's volume unit, litres unless gallons.
    const unit = this.units.getDefaults()['Volume'] === 'gallon' ? 'gallon' : 'liter';
    const volume = { unit, symbol: this.units.getSymbol(unit) };
    const colors = this.typeColors();
    const ignoreZones = this.ignoreZones();
    return tanks.map(t => this.buildView(t, (perType.get(t.type) ?? 0) > 1, theme, colors(t.type), ignoreZones, volume));
  });
  protected readonly hasTanks = computed(() => this.views().length > 0);

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => this.trackedIds.set(this.normalizeTracked(cfg)));
    });

    effect(() => {
      if (!this.runtime.options()) return;
      untracked(() => this.observeTanks());
    });
  }

  private normalizeTracked(cfg: IWidgetSvcConfig): string[] {
    const devices = cfg.tank?.trackedDevices;
    if (!Array.isArray(devices)) return [];
    const ids = devices
      .map(d => (d && typeof d.id === 'string' ? d.id.trim() : ''))
      .filter(id => id.length > 0);
    return WidgetTanksComponent.sortIds([...new Set(ids)]);
  }

  /** Tank ids in type order (fuel, water, grey, black, ...), then by instance. */
  public static sortIds(ids: string[]): string[] {
    const order = (id: string) => WidgetTanksComponent.TYPES[id.split('.')[0]]?.order ?? 99;
    return [...ids].sort((a, b) => order(a) - order(b) || a.localeCompare(b, undefined, { numeric: true }));
  }

  // ---- Data -------------------------------------------------------------------

  public static parsePath(path: string): { id: string; type: string; instance: string; key: string } | null {
    const match = /^self\.tanks\.([^.]+)\.([^.]+)\.(.+)$/.exec(path);
    if (!match) return null;
    const [, type, instance, key] = match;
    return { id: `${type}.${instance}`, type, instance, key };
  }

  /**
   * Observes the tank paths. The directive delivers the known ones at once, then each path's
   * latest update once per sample.
   */
  private observeTanks(): void {
    this.streams.observe(DEVICE_PATHS_KEY, (update, path) => this.onPathUpdate(path, update));
  }

  /**
   * One tank path update: its metadata (display name) and its value. Returns whether the widget
   * uses the path: a reading, of a tank it shows.
   */
  private onPathUpdate(path: string, update: IPathUpdate): boolean {
    const match = WidgetTanksComponent.parsePath(path);
    if (!match) return false;
    // A display name set in Signal K can arrive or change after the levels.
    if (this.pathMeta.record(path, update.meta) && match.key === 'currentLevel') {
      this.metaRevision.update(v => v + 1);
    }
    const { id, type, instance, key } = match;
    if (!this.discoveredIds().includes(id)) this.discoveredIds.update(ids => WidgetTanksComponent.sortIds([...ids, id]));
    const reading = WidgetTanksComponent.READING_KEYS.has(key);
    if (!reading && !WidgetTanksComponent.DESCRIPTIVE_KEYS.has(key)) return false;
    this.tanks.update(current => {
      const tank = { ...(current[id] ?? { id, type, instance }) } as TankSnapshot;
      // A stale reading keeps its last good value, shown greyed (`[kipStale]`).
      const stale = withStaleness(tank.stale, key, update.staleness);
      const changed = WidgetTanksComponent.applyValue(tank, key, shownValue(update) ?? null, update.state ?? null);
      if (!changed && stale === tank.stale) return current;
      tank.stale = stale;
      return { ...current, [id]: tank };
    });
    return reading && isDeviceShown(this.trackedIds(), id);
  }

  /** A tank shows once it has sent a level (or a volume and capacity), even with no reading now: it then shows '--'. */
  public static hasLevel(t: TankSnapshot): boolean {
    return t.currentLevel !== undefined || (t.currentVolume !== undefined && t.capacity != null && t.capacity > 0);
  }

  /** Fill level 0-1: the published level, else volume / capacity; null when neither is known. */
  public static level(t: TankSnapshot): number | null {
    return WidgetTanksComponent.levelReading(t).value;
  }

  /** The level and the path it comes from: currentLevel, else the volume against the capacity. */
  private static levelReading(t: TankSnapshot): { value: number | null; key: 'currentLevel' | 'currentVolume' | null } {
    if (t.currentLevel != null) return { value: t.currentLevel, key: 'currentLevel' };
    if (t.currentVolume != null && t.capacity != null && t.capacity > 0) return { value: clamp01(t.currentVolume / t.capacity), key: 'currentVolume' };
    return { value: null, key: null };
  }

  /** Applies one Signal K value to the snapshot; false when nothing changed or the key is not used. */
  public static applyValue(tank: TankSnapshot, key: string, value: unknown, state: TState | null): boolean {
    const num = typeof value === 'number' && Number.isFinite(value) ? value : null;
    switch (key) {
      case 'name': {
        const name = typeof value === 'string' ? value : null;
        if (tank.name === name) return false;
        tank.name = name;
        return true;
      }
      case 'currentLevel': {
        if (Object.is(tank.currentLevel, num) && Object.is(tank.currentLevelState ?? null, state ?? null)) return false;
        tank.currentLevel = num;
        tank.currentLevelState = state;
        return true;
      }
      case 'capacity':
        if (Object.is(tank.capacity, num)) return false;
        tank.capacity = num;
        return true;
      case 'currentVolume':
        if (Object.is(tank.currentVolume, num)) return false;
        tank.currentVolume = num;
        return true;
      default:
        return false;
    }
  }

  // ---- Display model ------------------------------------------------------------

  private buildView(
    t: TankSnapshot, sameTypeShared: boolean, theme: ITheme | null, colors: IControlColors, ignoreZones: boolean,
    volume: { unit: string; symbol: string }
  ): TankView {
    const levelReading = WidgetTanksComponent.levelReading(t);
    const raw = levelReading.value;
    const level = raw == null ? null : clamp01(raw);
    const state = t.currentLevelState ?? null;
    // Bar in the tank type's colour, percentage in the contrast colour; both take the zone colour in a zone.
    const shapeColor = resolveZoneAwareColor(state, colors.color, theme, ignoreZones);
    const valueColor = resolveZoneAwareColor(state, 'var(--kip-contrast-color)', theme, ignoreZones);
    const typeLabel = WidgetTanksComponent.TYPES[t.type]?.label ?? t.type;
    // Names live in Signal K: the display name set on the tank's level, then a name the sender
    // publishes, then the type (numbered by instance when a boat has several of that type).
    const name = this.meta.displayName(`self.tanks.${t.type}.${t.instance}.currentLevel`)
      || t.name || (sameTypeShared ? `${typeLabel} ${t.instance}` : typeLabel);
    // No reading: '--', an empty bar, and no volume worked out from the capacity.
    const percentText = level == null ? '--' : `${Math.round(level * 100)}`;
    // The level's staleness is the staleness of the path it comes from.
    const levelStaleness = (levelReading.key && t.stale?.[levelReading.key]) ?? null;
    return {
      id: t.id,
      name,
      percentText,
      ariaLabel: level == null ? `${name} no reading` : `${name} ${percentText} percent`,
      fraction: level,
      volumeText: this.volumeText(t, level, volume),
      shapeColor,
      valueColor,
      levelStaleness,
      // A volume worked out from the level is as stale as the level.
      volumeStaleness: t.currentVolume != null ? t.stale?.['currentVolume'] ?? null : levelStaleness,
    };
  }

  /** "124 / 690 L" from volume and capacity, in the user's volume unit. */
  private volumeText(t: TankSnapshot, level: number | null, volume: { unit: string; symbol: string }): string {
    const capacity = t.capacity != null ? this.units.convertToUnit(volume.unit, t.capacity) : null;
    const volumeRaw = t.currentVolume ?? (t.capacity != null && level != null ? t.capacity * level : null);
    const current = volumeRaw != null ? this.units.convertToUnit(volume.unit, volumeRaw) : null;
    const fmt = (v: number) => formatNumber(Math.round(v), 0);
    if (current != null && capacity != null) return `${fmt(current)} / ${fmt(capacity)} ${volume.symbol}`;
    if (current != null) return `${fmt(current)} ${volume.symbol}`;
    return '';
  }
}

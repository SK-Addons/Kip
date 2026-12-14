import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { IWidgetSvcConfig, TankLayout } from '../../core/interfaces/widgets-interface';
import { TState } from '../../core/interfaces/signalk-interfaces';
import { dimColor, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { IControlColors, controlColors } from '../shared/control-colors';
import { clamp01, formatNumber } from '../shared/electrical-format';
import { ElectricalMeta } from '../shared/electrical-meta';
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
  imports: [WidgetTitleComponent, NgTemplateOutlet]
})
export class WidgetTanksComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    ignoreZones: false,
    tankLayout: 'columns',
    tank: {
      trackedDevices: []
    }
  };

  private static readonly ROOT_PATTERN = 'self.tanks.*';
  private static readonly PATH_BATCH_WINDOW_MS = 500;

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

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly meta = new ElectricalMeta(this.data, this.units);

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, { id: string; type: string; instance: string; key: string; value: unknown; state: TState | null }>();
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
  /** Title in the contrast colour's dim tone, as other KIP widgets (tanks take their type colours). */
  protected readonly labelColor = computed(() => controlColors('contrast', this.theme()).dim);
  protected readonly percentUnit = computed(() => this.units.getSymbol('percent'));

  protected readonly views = computed<TankView[]>(() => {
    this.metaRevision();
    const theme = this.theme();
    const map = this.tanks();
    const tanks = this.visibleIds().map(id => map[id]).filter((t): t is TankSnapshot => !!t && WidgetTanksComponent.level(t) != null);
    const perType = new Map<string, number>();
    tanks.forEach(t => perType.set(t.type, (perType.get(t.type) ?? 0) + 1));
    // Volume unit once per batch: the user's volume unit, litres unless gallons.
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

    const tree = this.data.subscribePathTreeWithInitial(WidgetTanksComponent.ROOT_PATTERN);
    if (tree.initial.length) {
      for (const update of tree.initial) this.enqueuePathUpdate(update, true);
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }
    tree.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueuePathUpdate(update));
    // A display name set in Signal K can arrive or change after the levels.
    tree.meta$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(path => {
      const match = WidgetTanksComponent.parsePath(path);
      if (match?.key === 'currentLevel' && this.tanks()[match.id]) this.metaRevision.update(v => v + 1);
    });
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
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

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = WidgetTanksComponent.parsePath(update.path);
    if (!match) return;
    const value = update.update?.data?.value ?? null;
    const state = update.update?.state ?? null;
    this.pendingPathUpdates.set(`${match.id}::${match.key}`, { ...match, value, state });

    if (fromInitial) return;
    if (!this.initialPathPaintDone) {
      this.initialPathPaintDone = true;
      this.flushPendingPathUpdates();
      return;
    }
    if (this.pathBatchTimerId !== null) return;
    this.pathBatchTimerId = window.setTimeout(() => {
      this.pathBatchTimerId = null;
      this.flushPendingPathUpdates();
    }, WidgetTanksComponent.PATH_BATCH_WINDOW_MS);
  }

  private flushPendingPathUpdates(): void {
    if (!this.pendingPathUpdates.size) return;
    const updates = [...this.pendingPathUpdates.values()];
    this.pendingPathUpdates.clear();

    const known = new Set(this.discoveredIds());
    let discovered = false;
    for (const u of updates) {
      if (!known.has(u.id)) { known.add(u.id); discovered = true; }
    }
    if (discovered) this.discoveredIds.set(WidgetTanksComponent.sortIds([...known]));

    this.tanks.update(current => {
      let next = current;
      let changed = false;
      for (const u of updates) {
        const tank = { ...(next[u.id] ?? { id: u.id, type: u.type, instance: u.instance }) } as TankSnapshot;
        if (!WidgetTanksComponent.applyValue(tank, u.key, u.value, u.state)) continue;
        if (!changed) { next = { ...next }; changed = true; }
        next[u.id] = tank;
      }
      return changed ? next : current;
    });
  }

  /** Fill level 0-1: the published level, else volume / capacity; null when neither is known. */
  public static level(t: TankSnapshot): number | null {
    if (t.currentLevel != null) return t.currentLevel;
    if (t.currentVolume != null && t.capacity != null && t.capacity > 0) return clamp01(t.currentVolume / t.capacity);
    return null;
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
    const level = clamp01(WidgetTanksComponent.level(t) ?? 0);
    const state = t.currentLevelState ?? null;
    // Bar in the tank type's colour, percentage in the contrast colour; both take the zone colour in a zone.
    const shapeColor = resolveZoneAwareColor(state, colors.color, theme, ignoreZones);
    const valueColor = resolveZoneAwareColor(state, 'var(--kip-contrast-color)', theme, ignoreZones);
    const typeLabel = WidgetTanksComponent.TYPES[t.type]?.label ?? t.type;
    // Names live in Signal K: the display name set on the tank's level, then a name the sender
    // publishes, then the type (numbered by instance when a boat has several of that type).
    const name = this.meta.displayName(`self.tanks.${t.type}.${t.instance}.currentLevel`)
      || t.name || (sameTypeShared ? `${typeLabel} ${t.instance}` : typeLabel);
    const percentText = `${Math.round(level * 100)}`;
    return {
      id: t.id,
      name,
      percentText,
      ariaLabel: `${name} ${percentText} percent`,
      fraction: level,
      volumeText: this.volumeText(t, level, volume),
      shapeColor,
      valueColor,
      unitColor: dimColor(valueColor, theme),
    };
  }

  /** "124 / 690 L" from volume and capacity, in the user's volume unit. */
  private volumeText(t: TankSnapshot, level: number, volume: { unit: string; symbol: string }): string {
    const capacity = t.capacity != null ? this.units.convertToUnit(volume.unit, t.capacity) : null;
    const volumeRaw = t.currentVolume ?? (t.capacity != null ? t.capacity * level : null);
    const current = volumeRaw != null ? this.units.convertToUnit(volume.unit, volumeRaw) : null;
    const fmt = (v: number) => formatNumber(Math.round(v), 0);
    if (current != null && capacity != null) return `${fmt(current)} / ${fmt(capacity)} ${volume.symbol}`;
    if (current != null) return `${fmt(current)} ${volume.symbol}`;
    return '';
  }
}

import { Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { skip } from 'rxjs';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { DataService, IPathUpdateWithPath } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { NotificationsService, INotification } from '../../core/services/notifications.service';
import { EngineLayout, IDataHighlight, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ISkZone, States, TState } from '../../core/interfaces/signalk-interfaces';
import { dimColor, getColors, resolveZoneAwareColor } from '../../core/utils/themeColors.utils';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { getHighlights } from '../../core/utils/zones-highlight.utils';
import { adjustLinearScaleAndMajorTicks } from '../../core/utils/dataScales.util';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { SvgDialGaugeComponent, DialNeedleStyle } from '../svg-dial-gauge/svg-dial-gauge.component';
import { ENGINE_ICONS, EngineIconKind } from './engine-icons';
import type { ITheme } from '../../core/services/app-service';
import type { EngineAlarm, EngineLamp, EngineReadingKind, EngineReadingView, EngineSnapshot, EngineView } from './widget-engine.types';

/**
 * Engine panel for one or more engines (Signal K `propulsion.<id>`): revs, oil pressure, coolant
 * temperature, alternator voltage, fuel rate, load and hours, in four layouts. Readings an
 * engine does not publish are left out. Readings take their zone colour, as in KIP. On/off engine
 * alarms (`notifications.propulsion.<id>.*`) light a lamp only while active, and only when no
 * reading on the layout already shows them.
 */
@Component({
  selector: 'widget-engine',
  templateUrl: './widget-engine.component.html',
  styleUrl: './widget-engine.component.scss',
  imports: [WidgetTitleComponent, SvgDialGaugeComponent, NgTemplateOutlet]
})
export class WidgetEngineComponent implements OnDestroy {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    color: 'contrast',
    ignoreZones: false,
    engineLayout: 'classic',
    engineMaxRpm: 4000,
    engineShowBar: true,
    engineShowNeedle: true,
    engineNeedleStyle: 'floating',
    engine: {
      trackedDevices: []
    }
  };

  private static readonly ROOT_PATTERN = 'self.propulsion.*';
  /** Readings whose Signal K metadata (display name, display range, zones) the widget uses. */
  private static readonly META_KEYS = new Set(['revolutions', 'oilPressure', 'temperature', 'coolantTemperature', 'alternatorVoltage', 'fuel.rate', 'engineLoad']);
  private static readonly PATH_BATCH_WINDOW_MS = 500;
  /** Dial needle and bar move to a new value over (almost) one update batch. */
  protected readonly dialAnimationMs = WidgetEngineComponent.PATH_BATCH_WINDOW_MS - 25;

  /** On/off alarms and the lamp / reading they belong to. Informational flags (preheat, neutral start) are left out. */
  private static readonly ALARM_KINDS: Record<string, EngineIconKind> = {
    lowOilPressure: 'oil', lowOilLevel: 'oil',
    overTemperature: 'temp', lowCoolantLevel: 'temp', waterFlow: 'temp',
    lowSystemVoltage: 'volts', chargeIndicator: 'volts',
    checkEngine: 'engine', lowFuelPressure: 'engine', waterInFuel: 'engine', highBoostPressure: 'engine',
    revLimitExceeded: 'engine', eGRSystem: 'engine', throttlePositionSensor: 'engine', emergencyStopMode: 'engine',
    warningLevel1: 'engine', warningLevel2: 'engine', powerReduction: 'engine', maintenanceNeeded: 'engine',
    commError: 'engine', shuttingDown: 'engine'
  };

  /** Readings each layout shows (revs always). The classic single-engine cluster adds fuel. */
  private static readonly LAYOUT_READINGS: Record<EngineLayout, EngineReadingKind[]> = {
    dial: ['oil', 'temp', 'volts', 'fuel', 'load', 'hours'],
    columns: ['oil', 'temp', 'volts', 'fuel', 'hours'],
    compact: [],
    classic: ['oil', 'temp', 'volts', 'fuel']
  };

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly data = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly notifications = inject(NotificationsService);
  private readonly destroyRef = inject(DestroyRef);

  private pathBatchTimerId: number | null = null;
  private initialPathPaintDone = false;
  private readonly pendingPathUpdates = new Map<string, { id: string; key: string; value: unknown; state: TState | null }>();
  /** Paths whose metadata is watched; bumping `metaRevision` recomputes the views when it changes. */
  private readonly metaPaths = new Set<string>();
  private readonly metaRevision = signal(0);

  protected readonly discoveredIds = signal<string[]>([]);
  protected readonly trackedIds = signal<string[]>([]);
  protected readonly engines = signal<Record<string, EngineSnapshot>>({});
  protected readonly alarms = signal<Record<string, EngineAlarm[]>>({});

  protected readonly visibleIds = computed(() => {
    const tracked = this.trackedIds();
    return tracked.length ? tracked : this.discoveredIds();
  });
  protected readonly hasEngines = computed(() => this.visibleIds().some(id => !!this.engines()[id]));

  protected readonly layout = computed<EngineLayout>(() => {
    const layout = this.runtime.options()?.engineLayout;
    return layout === 'dial' || layout === 'columns' || layout === 'compact' ? layout : 'classic';
  });
  /** Classic dials: arc, needle and needle shape, applied to the tachometer and every small dial. */
  protected readonly dialShowBar = computed(() => this.runtime.options()?.engineShowBar !== false);
  protected readonly dialShowNeedle = computed(() => this.runtime.options()?.engineShowNeedle !== false);
  protected readonly dialNeedleStyle = computed<DialNeedleStyle>(() => {
    const style = this.runtime.options()?.engineNeedleStyle;
    return style === 'cursor' || style === 'pointer' ? style : 'floating';
  });
  protected readonly maxRpm = computed(() => {
    const max = Number(this.runtime.options()?.engineMaxRpm);
    // Missing: 4000; below 1000: clamped to 1000.
    return Number.isFinite(max) && max > 0 ? Math.max(1000, max) : 4000;
  });
  protected readonly ignoreZones = computed(() => this.runtime.options()?.ignoreZones ?? false);
  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'blue');
  protected readonly palette = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.colorRole(), theme) : null;
  });
  /** Title in the widget colour's dim tone, as other KIP widgets. */
  protected readonly labelColor = computed(() => this.palette()?.dim ?? 'var(--kip-contrast-dim-color)');
  /** Dial face ring: dim shade of the widget colour, like the radial gauge. */
  protected readonly scaleColor = computed(() => this.palette()?.dim ?? 'var(--kip-contrast-dim-color)');
  protected readonly rpmUnit = computed(() => this.units.getSymbol('rpm'));

  protected iconParts(kind: EngineIconKind) {
    return ENGINE_ICONS[kind] ?? [];
  }

  protected readonly views = computed<EngineView[]>(() => {
    this.metaRevision();
    const theme = this.theme();
    const map = this.engines();
    const alarms = this.alarms();
    const ids = this.visibleIds().filter(id => !!map[id]);
    const layout = this.layout();
    // When several engines share the classic tile, each gets a tachometer and up to three small dials:
    // the first three of oil, coolant, volts and fuel that the engine reports.
    const shown = WidgetEngineComponent.LAYOUT_READINGS[layout];
    const limit = layout === 'classic' && ids.length > 1 ? 3 : Infinity;
    return ids.map(id => this.buildView(map[id], alarms[id] ?? [], shown, theme, limit));
  });

  /** Classic layout with several engines: the same dial size for every engine, sized by the busiest one. */
  protected readonly smallDialSlots = computed(() => Math.max(1, ...this.views().map(v => v.readings.length)));

  /** Engine names only tell engines apart: a single engine is named by the widget title. */
  protected readonly showNames = computed(() => this.views().length > 1);
  protected readonly displayLabel = computed(() => {
    const views = this.views();
    return views.length === 1 ? views[0].name : 'Engines';
  });

  /** Classic layout with one engine: small dials split either side of the tachometer. */
  protected readonly classicSides = computed(() => {
    const views = this.views();
    if (views.length !== 1) return null;
    const dials = views[0].readings.filter(r => r.kind !== 'hours' && r.kind !== 'load');
    const half = Math.ceil(dials.length / 2);
    return { left: dials.slice(0, half), right: dials.slice(half) };
  });

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => this.trackedIds.set(this.normalizeTracked(cfg)));
    });

    const tree = this.data.subscribePathTreeWithInitial(WidgetEngineComponent.ROOT_PATTERN);
    if (tree.initial.length) {
      for (const update of tree.initial) this.enqueuePathUpdate(update, true);
      this.flushPendingPathUpdates();
      this.initialPathPaintDone = true;
    }
    tree.live$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update => this.enqueuePathUpdate(update));

    this.notifications.observeNotifications()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(list => this.alarms.set(WidgetEngineComponent.activeAlarms(list)));
  }

  ngOnDestroy(): void {
    if (this.pathBatchTimerId !== null) {
      clearTimeout(this.pathBatchTimerId);
      this.pathBatchTimerId = null;
    }
    for (const path of this.metaPaths) this.data.unsubscribePath(path, 'default');
    this.metaPaths.clear();
  }

  /** Active engine alarms per engine id, from the notification list. */
  public static activeAlarms(list: INotification[]): Record<string, EngineAlarm[]> {
    const out: Record<string, EngineAlarm[]> = {};
    for (const n of list) {
      const match = /^notifications\.propulsion\.([^.]+)\.([^.]+)$/.exec(n.path);
      if (!match) continue;
      const [, id, name] = match;
      const kind = WidgetEngineComponent.ALARM_KINDS[name];
      const state = n.value?.state as TState | undefined;
      if (!kind || !state || state === States.Normal || state === States.Nominal) continue;
      (out[id] ??= []).push({ name, kind, state });
    }
    return out;
  }

  private normalizeTracked(cfg: IWidgetSvcConfig): string[] {
    const devices = cfg.engine?.trackedDevices;
    if (!Array.isArray(devices)) return [];
    const ids = devices
      .map(d => (d && typeof d.id === 'string' ? d.id.trim() : ''))
      .filter(id => id.length > 0);
    return [...new Set(ids)].sort(compareIds);
  }

  // ---- Data -------------------------------------------------------------------

  private enqueuePathUpdate(update: IPathUpdateWithPath, fromInitial = false): void {
    const match = WidgetEngineComponent.parsePath(update.path);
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
    }, WidgetEngineComponent.PATH_BATCH_WINDOW_MS);
  }

  public static parsePath(path: string): { id: string; key: string } | null {
    const match = /^self\.propulsion\.([^.]+)\.(.+)$/.exec(path);
    return match ? { id: match[1], key: match[2] } : null;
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
    if (discovered) this.discoveredIds.set([...known].sort(compareIds));
    for (const u of updates) {
      if (WidgetEngineComponent.META_KEYS.has(u.key)) this.watchMeta(`self.propulsion.${u.id}.${u.key}`);
    }

    this.engines.update(current => {
      let next = current;
      let changed = false;
      for (const u of updates) {
        const engine = { ...(next[u.id] ?? { id: u.id }) } as EngineSnapshot;
        if (!WidgetEngineComponent.applyValue(engine, u.key, u.value, u.state)) continue;
        if (!changed) { next = { ...next }; changed = true; }
        next[u.id] = engine;
      }
      return changed ? next : current;
    });
  }

  /** Recomputes the views when Signal K metadata arrives or changes on a path the widget reads. */
  private watchMeta(path: string): void {
    if (this.metaPaths.has(path)) return;
    this.metaPaths.add(path);
    this.data.subscribePath(path, 'default');
    this.data.getPathMetaObservable(path)
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.metaRevision.update(v => v + 1));
  }

  /** Applies one Signal K value to the snapshot; false when nothing changed or the key is not used. */
  public static applyValue(engine: EngineSnapshot, key: string, value: unknown, state: TState | null): boolean {
    const num = typeof value === 'number' && Number.isFinite(value) ? value : null;
    const set = <K extends keyof EngineSnapshot>(field: K, v: EngineSnapshot[K], stateField?: keyof EngineSnapshot): boolean => {
      const sameValue = Object.is(engine[field], v);
      const sameState = !stateField || Object.is(engine[stateField] ?? null, state ?? null);
      if (sameValue && sameState) return false;
      engine[field] = v;
      if (stateField) (engine as unknown as Record<string, unknown>)[stateField] = state;
      return true;
    };
    switch (key) {
      case 'label': return set('label', typeof value === 'string' ? value : null);
      case 'revolutions': return set('revolutions', num, 'revolutionsState');
      case 'oilPressure': return set('oilPressure', num, 'oilPressureState');
      case 'temperature': return set('temperature', num, 'temperatureState');
      case 'coolantTemperature': return set('coolantTemperature', num, 'coolantTemperatureState');
      case 'alternatorVoltage': return set('alternatorVoltage', num, 'alternatorVoltageState');
      case 'fuel.rate': {
        if (num != null && num > (engine.fuelRateMax ?? 0)) engine.fuelRateMax = num;
        return set('fuelRate', num, 'fuelRateState');
      }
      case 'engineLoad': return set('engineLoad', num, 'engineLoadState');
      case 'runTime': return set('runTime', num);
      default: return false;
    }
  }

  // ---- Display model ------------------------------------------------------------

  private buildView(e: EngineSnapshot, alarms: EngineAlarm[], shown: EngineReadingKind[], theme: ITheme | null, limit = Infinity): EngineView {
    const ignoreZones = this.ignoreZones();
    const widgetColor = this.palette()?.color ?? 'var(--kip-contrast-color)';
    const readings: EngineReadingView[] = [];

    // Alarms and zones for a reading on the layout show on that reading. A reading the layout
    // does not show (e.g. the compact strip) passes its state to the matching lamp instead; load,
    // which has no lamp of its own, passes it to the engine lamp.
    const shownKinds = new Set<EngineIconKind>();
    const hiddenStates: Partial<Record<EngineIconKind, TState>> = {};
    const alarmState = (kind: EngineIconKind): TState | null =>
      mostSevereState(alarms.filter(a => a.kind === kind).map(a => a.state));
    const pushReading = (kind: EngineReadingKind, view: EngineReadingView | null) => {
      if (!view) return;
      const ownLamp = kind === 'oil' || kind === 'temp' || kind === 'volts' || kind === 'fuel' ? kind : null;
      const lampKind: EngineIconKind | null = ownLamp ?? (kind === 'load' ? 'engine' : null);
      if (!shown.includes(kind) || readings.length >= limit) {
        if (lampKind && view.state) hiddenStates[lampKind] = mostSevereState([hiddenStates[lampKind] ?? null, view.state]) ?? undefined;
        return;
      }
      readings.push(view);
      // The reading takes over its lamp only when it displays that lamp's alarm.
      if (ownLamp && (!alarmState(ownLamp) || view.state)) shownKinds.add(ownLamp);
    };

    // Coolant: `coolantTemperature` when published, else the engine `temperature`.
    const tempPath = e.coolantTemperature != null ? 'coolantTemperature' : 'temperature';
    const temp = e.coolantTemperature ?? e.temperature ?? null;
    const tempState = e.coolantTemperature != null ? e.coolantTemperatureState : e.temperatureState;

    pushReading('oil', this.reading(e.id, 'oil', 'oilPressure', e.oilPressure, e.oilPressureState, alarmState('oil'), theme, ignoreZones, widgetColor));
    pushReading('temp', this.reading(e.id, 'temp', tempPath, temp, tempState, alarmState('temp'), theme, ignoreZones, widgetColor));
    pushReading('volts', this.reading(e.id, 'volts', 'alternatorVoltage', e.alternatorVoltage, e.alternatorVoltageState, alarmState('volts'), theme, ignoreZones, widgetColor));
    pushReading('fuel', this.reading(e.id, 'fuel', 'fuel.rate', e.fuelRate, e.fuelRateState, alarmState('fuel'), theme, ignoreZones, widgetColor));
    pushReading('load', this.reading(e.id, 'load', 'engineLoad', e.engineLoad, e.engineLoadState, null, theme, ignoreZones, widgetColor));
    pushReading('hours', this.reading(e.id, 'hours', 'runTime', e.runTime, null, null, theme, true, widgetColor));

    // A lamp is only lit while alerting, so it always takes its zone colour.
    const lamps: EngineLamp[] = [];
    for (const kind of ['oil', 'temp', 'volts', 'fuel', 'engine'] as EngineIconKind[]) {
      if (shownKinds.has(kind)) continue;
      const state = mostSevereState([alarmState(kind), hiddenStates[kind] ?? null]);
      if (state && theme) lamps.push({ kind, color: resolveZoneAwareColor(state, theme.zoneAlarm, theme, false) });
    }

    // Revs. Scale: the Signal K display range for revolutions, else the widget's maximum setting;
    // the dial ends exactly there, and the zones are drawn against the same maximum.
    const rpm = e.revolutions != null ? e.revolutions * 60 : null;
    const rpmRange = this.displayRange(e.id, 'revolutions', 'rpm');
    const rpmMax = rpmRange && rpmRange.max > 0 ? rpmRange.max : this.maxRpm();
    const rpmScale = adjustLinearScaleAndMajorTicks(0, rpmMax / 1000);
    const rpmState = ignoreZones ? null : e.revolutionsState ?? null;
    const rpmColor = resolveZoneAwareColor(rpmState, widgetColor, theme, ignoreZones);
    const rpmZones = theme && !ignoreZones ? this.highlights(e.id, 'revolutions', 'rpm', 0, rpmMax, theme) : [];
    const rpmHighlights = rpmZones.map(h => ({ ...h, from: h.from / 1000, to: h.to / 1000 }));
    // The same zones as bands on the revs bar (columns and compact), in percent of its length.
    const pct = (v: number) => Math.min(100, Math.max(0, v / rpmMax * 100));
    const rpmBands = rpmZones
      .map(h => ({ left: pct(h.from), width: pct(h.to) - pct(h.from), color: h.color }))
      .filter(b => b.width > 0);

    return {
      id: e.id,
      // Names live in Signal K: the display name set on the engine's revs, then its label, then the id.
      name: this.data.getPathMeta(`self.propulsion.${e.id}.revolutions`)?.displayName?.trim() || e.label || titleCase(e.id),
      rpmText: rpm == null ? '--' : Math.round(rpm).toLocaleString(),
      rpmK: rpm == null ? 0 : rpm / 1000,
      rpmMaxK: rpmMax / 1000,
      rpmTicks: rpmScale.majorTicks,
      rpmMinorTicks: rpmScale.minorTicks ?? [],
      rpmLabelTicks: rpmScale.labelTicks ?? rpmScale.majorTicks,
      rpmFraction: rpm == null ? 0 : Math.min(1, Math.max(0, rpm / rpmMax)),
      rpmColor,
      rpmUnitColor: dimColor(rpmColor, theme),
      rpmHighlights,
      rpmBands,
      hoursText: e.runTime != null ? `${formatNumber(e.runTime / 3600, 1)} ${this.units.getSymbol('Hours')}` : '',
      readings,
      lamps,
    };
  }

  private reading(
    engineId: string, kind: EngineReadingKind, path: string, raw: number | null | undefined, zoneState: TState | null | undefined,
    alarm: TState | null, theme: ITheme | null, ignoreZones: boolean, widgetColor: string
  ): EngineReadingView | null {
    if (raw == null) return null;
    const fmt = this.format(kind, raw, engineId, path);
    if (!fmt) return null;
    // An active alarm on the reading counts like its zone; the most severe one wins. Ignore zones
    // drops the Signal K zone state only: an active alarm always shows.
    const alerting = ignoreZones ? alarm : mostSevereState([zoneState ?? null, alarm]);
    const valueColor = resolveZoneAwareColor(ignoreZones ? alarm : alerting ?? zoneState, widgetColor, theme, false);
    const highlights = theme && !ignoreZones && fmt.unitKey
      ? this.highlights(engineId, path, fmt.unitKey, fmt.min, fmt.max, theme)
      : [];
    return {
      kind,
      label: READING_LABELS[kind],
      valueText: fmt.text,
      unit: fmt.unit,
      valueColor,
      unitColor: dimColor(valueColor, theme),
      state: alerting ?? undefined,
      value: fmt.value,
      min: fmt.min,
      max: fmt.max,
      majorTicks: fmt.ticks,
      minorTicks: minorTicks(fmt.ticks),
      highlights
    };
  }

  /**
   * Display value, unit and dial scale for a reading, in the user's default units. The scale is the
   * reading's Signal K display range (`meta.displayScale`, per engine) when set, else a default.
   */
  private format(kind: EngineReadingKind, raw: number, engineId: string, path: string): { text: string; unit: string; value: number; min: number; max: number; ticks: number[]; unitKey: string } | null {
    const defaults = this.units.getDefaults();
    const convert = (unit: string) => this.units.convertToUnit(unit, raw);
    const scaled = (unit: string, fallback: { min: number; max: number }) => {
      const range = this.displayRange(engineId, path, unit) ?? fallback;
      const ticks = niceTicks(range.min, range.max);
      return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
    };
    switch (kind) {
      case 'oil': {
        const unit = ['bar', 'psi', 'kPa'].includes(defaults['Pressure']) ? defaults['Pressure'] : 'bar';
        const v = convert(unit);
        if (v == null) return null;
        const scale = scaled(unit, { min: 0, max: unit === 'psi' ? 100 : unit === 'kPa' ? 600 : 6 });
        return { text: formatNumber(v, unit === 'bar' ? 1 : 0), unit: this.units.getSymbol(unit), value: v, ...scale, unitKey: unit };
      }
      case 'temp': {
        const unit = defaults['Temperature'] === 'fahrenheit' ? 'fahrenheit' : 'celsius';
        const v = convert(unit);
        if (v == null) return null;
        const scale = scaled(unit, unit === 'fahrenheit' ? { min: 100, max: 250 } : { min: 40, max: 120 });
        return { text: formatNumber(v, 0), unit: this.units.getSymbol(unit), value: v, ...scale, unitKey: unit };
      }
      case 'volts': {
        // Default range follows the system voltage: 12 V or 24 V.
        const scale = scaled('V', raw > 18 ? { min: 20, max: 32 } : { min: 10, max: 16 });
        return { text: formatNumber(raw, 1), unit: this.units.getSymbol('V'), value: raw, ...scale, unitKey: 'V' };
      }
      case 'fuel': {
        // Fuel rate reads per hour: gallons when the Flow unit is in gallons, else litres.
        const unit = defaults['Flow'] === 'g/h' || defaults['Flow'] === 'g/min' ? 'g/h' : 'l/h';
        const v = convert(unit);
        if (v == null) return null;
        // Default range: grows with the highest rate seen (never shrinks back), in steps of 20 L/h or 5 gal/h.
        const step = unit === 'g/h' ? 5 : 20;
        const seen = this.units.convertToUnit(unit, this.engines()[engineId]?.fuelRateMax ?? raw) ?? v;
        const scale = scaled(unit, { min: 0, max: Math.max(step, Math.ceil((Math.max(seen, v) * 1.25) / step) * step) });
        return { text: formatNumber(v, 1), unit: this.units.getSymbol(unit), value: v, ...scale, unitKey: unit };
      }
      case 'load': {
        const v = raw * 100;
        return { text: formatNumber(v, 0), unit: this.units.getSymbol('percent'), value: v, min: 0, max: 100, ticks: [0, 50, 100], unitKey: 'percent' };
      }
      case 'hours': {
        const v = raw / 3600;
        return { text: formatNumber(v, 0), unit: this.units.getSymbol('Hours'), value: v, min: 0, max: Math.max(1, v), ticks: [], unitKey: '' };
      }
    }
  }

  /** A reading's Signal K display range (`meta.displayScale` lower / upper, SI) in display units; null when not set. */
  private displayRange(engineId: string, key: string, unit: string): { min: number; max: number } | null {
    const scale = this.data.getPathMeta(`self.propulsion.${engineId}.${key}`)?.displayScale;
    if (!scale || scale.upper == null) return null;
    const max = unit === 'V' ? scale.upper : this.units.convertToUnit(unit, scale.upper);
    const min = scale.lower == null ? 0 : unit === 'V' ? scale.lower : this.units.convertToUnit(unit, scale.lower);
    return max != null && min != null && max > min ? { min, max } : null;
  }

  private highlights(engineId: string, key: string, unit: string, min: number, max: number, theme: ITheme): IDataHighlight[] {
    const zones = this.data.getPathMeta(`self.propulsion.${engineId}.${key}`)?.zones as ISkZone[] | undefined;
    if (!Array.isArray(zones) || !zones.length) return [];
    return getHighlights(zones, theme, unit, this.units, min, max);
  }
}

const READING_LABELS: Record<EngineReadingKind, string> = {
  oil: 'Oil', temp: 'Coolant', volts: 'Volts', fuel: 'Fuel', load: 'Load', hours: 'Hours'
};

/** Round dial ticks spanning [min, max]: 3 to 6 major ticks on a 1 / 2 / 2.5 / 5 x 10^n step. */
export function niceTicks(min: number, max: number): number[] {
  if (!(max > min)) return [min, min + 1];
  const raw = (max - min) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => (max - min) / s <= 6) ?? 10 * mag;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

/** Minor dial ticks: five steps between major ticks. */
export function minorTicks(major: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < major.length; i++) {
    const step = (major[i] - major[i - 1]) / 5;
    for (let j = 1; j < 5; j++) out.push(Number((major[i - 1] + j * step).toFixed(6)));
  }
  return out;
}

/** Engine ids in natural order (2 before 10). */
function compareIds(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

function titleCase(id: string): string {
  if (/^\d+$/.test(id)) return `Engine ${id}`;
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function formatNumber(v: number, decimals: number): string {
  return v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

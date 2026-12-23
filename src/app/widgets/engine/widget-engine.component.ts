import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import type { IPathUpdate } from '../../core/data/data.service';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { UnitsService } from '../../core/data/units.service';
import { NotificationsService, INotification } from '../../core/notifications/notifications.service';
import { EngineLayout, IDataHighlight, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ISkZone, States, TState } from '../../core/interfaces/signalk-interfaces';
import { resolveZoneAwareColor } from '../../core/utils/theme-colors.util';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { getHighlights } from '../../core/utils/zones-highlight.util';
import { adjustLinearScaleAndMajorTicks } from '../../core/utils/data-scales.util';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { SvgDialGaugeComponent, DialNeedleStyle } from '../../widget-kit/gauges/svg-dial-gauge/svg-dial-gauge.component';
import { controlColors } from '../../widget-kit/controls/control-colors';
import { type ElectricalBand, clamp01, formatNumber } from '../../widget-kit/devices/electrical-format';
import { ElectricalMeta } from '../../widget-kit/devices/electrical-meta';
import { PathMetaStore } from '../../widget-kit/devices/path-meta-store';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath, isDeviceShown } from '../../widget-kit/devices/device-discovery';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { shownValue, withStaleness } from '../../widget-kit/stale/stale-reading';
import { ENGINE_ICONS, EngineIconKind, EngineIconPart } from './engine-icons';
import type { ITheme } from '../../core/display/app-service';
import type {
  EngineAlarm, EngineDialScale, EngineLamp, EngineReadingKind, EngineReadingView, EngineRpmDial, EngineSnapshot, EngineView
} from './widget-engine.types';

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
  imports: [WidgetLayoutComponent, SvgDialGaugeComponent, NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective]
})
export class WidgetEngineComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private static readonly ROOT_PATTERN = 'self.propulsion.*';

  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath(WidgetEngineComponent.ROOT_PATTERN, 'Engines') },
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

  /** Readings whose Signal K metadata (display name, display range, zones) the widget uses. */
  private static readonly META_KEYS = new Set(['revolutions', 'oilPressure', 'temperature', 'coolantTemperature', 'alternatorVoltage', 'fuel.rate', 'engineLoad']);
  /** Live readings `applyValue` uses: their staleness counts for the widget. */
  private static readonly READING_KEYS = new Set([...WidgetEngineComponent.META_KEYS, 'runTime']);
  /** Descriptive values `applyValue` uses, often sent once: applied, but their staleness does not count. */
  private static readonly DESCRIPTIVE_KEYS = new Set(['label']);
  private static readonly ALARM_PREFIX = 'notifications.propulsion.';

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
  private static readonly LAYOUT_READINGS: Record<EngineLayout, readonly EngineReadingKind[]> = {
    dial: ['oil', 'temp', 'volts', 'fuel', 'load', 'hours'],
    columns: ['oil', 'temp', 'volts', 'fuel', 'hours'],
    compact: [],
    classic: ['oil', 'temp', 'volts', 'fuel']
  };

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetDataDirective);
  private readonly units = inject(UnitsService);
  private readonly notifications = inject(NotificationsService);
  private readonly destroyRef = inject(DestroyRef);
  /** Signal K metadata of the engine paths, as their updates deliver it. */
  private readonly pathMeta = new PathMetaStore();
  private readonly meta = new ElectricalMeta(this.pathMeta.get, this.units);
  /** Static dial parts (ticks, zones), kept per engine and reading while their inputs do not change. */
  private readonly dialParts = new Memo();

  /** Bumped when Signal K metadata changes on an engine path: recomputes the views. */
  private readonly metaRevision = signal(0);

  protected readonly discoveredIds = signal<string[]>([]);
  protected readonly trackedIds = signal<string[]>([]);
  protected readonly engines = signal<Record<string, EngineSnapshot>>({});
  protected readonly alarms = signal<Record<string, EngineAlarm[]>>({});

  protected readonly visibleIds = computed(() => {
    const tracked = this.trackedIds();
    return tracked.length ? tracked : this.discoveredIds();
  });

  /** Dial needle and bar move to a new value over (almost) one sample of the engine paths. */
  protected readonly dialAnimationMs = computed(() => {
    const paths = this.runtime.options()?.paths as Record<string, { sampleTime?: number }> | undefined;
    return Math.max(0, (paths?.[DEVICE_PATHS_KEY]?.sampleTime ?? 500) - 25);
  });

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
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.runtime.options()?.color ?? 'blue');
  /** Widget colour; its dim shade is the dial face ring, as in other KIP widgets. */
  protected readonly widgetColors = computed(() => controlColors(this.colorRole(), this.theme()));
  protected readonly rpmUnit = computed(() => this.units.getSymbol('rpm'));
  /** Lamp icon parts by kind (keyed by string: the lamp template's context is untyped). */
  protected readonly icons: Readonly<Record<string, EngineIconPart[]>> = ENGINE_ICONS;

  protected readonly views = computed<EngineView[]>(() => {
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
  protected readonly hasEngines = computed(() => this.views().length > 0);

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
    const dials = views[0].readings;
    const half = Math.ceil(dials.length / 2);
    return { left: dials.slice(0, half), right: dials.slice(half) };
  });

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => this.trackedIds.set(this.normalizeTracked(cfg)));
    });

    effect(() => {
      if (!this.runtime.options()) return;
      untracked(() => this.observeEngines());
    });

    this.notifications.observeNotifications()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(list => {
        const next = WidgetEngineComponent.activeAlarms(list);
        if (!sameAlarms(this.alarms(), next)) this.alarms.set(next);
      });
  }

  /** Active engine alarms per engine id, from the notification list. */
  public static activeAlarms(list: INotification[]): Record<string, EngineAlarm[]> {
    const out: Record<string, EngineAlarm[]> = {};
    for (const n of list) {
      if (n.context !== 'self' || !n.path?.startsWith(WidgetEngineComponent.ALARM_PREFIX)) continue;
      const match = /^notifications\.propulsion\.([^.]+)\.([^.]+)$/.exec(n.path);
      if (!match) continue;
      const [, id, name] = match;
      const kind = WidgetEngineComponent.ALARM_KINDS[name];
      const state = n.value?.state as TState | undefined;
      if (!kind || !state || state === States.Normal || state === States.Nominal) continue;
      (out[id] ??= []).push({ kind, state });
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

  /**
   * Observes the engine paths. The directive delivers the known ones at once, then each path's
   * latest update once per sample.
   */
  private observeEngines(): void {
    this.streams.observe(DEVICE_PATHS_KEY, (update, path) => this.onPathUpdate(path, update));
  }

  /**
   * One engine path update: its metadata (names, display ranges, zones) and its value. Returns
   * whether the widget uses the path: a reading it shows, of an engine it shows. Other
   * `propulsion.*` keys are dropped.
   */
  private onPathUpdate(path: string, update: IPathUpdate): boolean {
    const match = WidgetEngineComponent.parsePath(path);
    if (!match) return false;
    const reading = WidgetEngineComponent.READING_KEYS.has(match.key);
    if (!reading && !WidgetEngineComponent.DESCRIPTIVE_KEYS.has(match.key)) return false;
    // Metadata can arrive or change after the values: a change recomputes the views.
    if (this.pathMeta.record(path, update.meta) && WidgetEngineComponent.META_KEYS.has(match.key)) {
      this.metaRevision.update(v => v + 1);
    }
    const { id, key } = match;
    if (!this.discoveredIds().includes(id)) this.discoveredIds.update(ids => [...ids, id].sort(compareIds));
    this.engines.update(current => {
      const engine = { ...(current[id] ?? { id }) } as EngineSnapshot;
      // A stale reading keeps its last good value, shown greyed (`[kipStale]`).
      const stale = withStaleness(engine.stale, key, update.staleness);
      const changed = WidgetEngineComponent.applyValue(engine, key, shownValue(update) ?? null, update.state ?? null);
      if (!changed && stale === engine.stale) return current;
      engine.stale = stale;
      return { ...current, [id]: engine };
    });
    return reading && isDeviceShown(this.trackedIds(), id);
  }

  public static parsePath(path: string): { id: string; key: string } | null {
    const match = /^self\.propulsion\.([^.]+)\.(.+)$/.exec(path);
    return match ? { id: match[1], key: match[2] } : null;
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

  /** The Coolant reading: `coolantTemperature` when published (even with no reading now), else the engine `temperature`. */
  private static coolant(e: EngineSnapshot): { key: string; value: number | null | undefined; state: TState | null } {
    return e.coolantTemperature !== undefined
      ? { key: 'coolantTemperature', value: e.coolantTemperature, state: e.coolantTemperatureState ?? null }
      : { key: 'temperature', value: e.temperature, state: e.temperatureState ?? null };
  }

  // ---- Display model ------------------------------------------------------------

  private buildView(e: EngineSnapshot, alarms: EngineAlarm[], shown: readonly EngineReadingKind[], theme: ITheme | null, limit: number): EngineView {
    const revision = this.metaRevision();
    const layout = this.layout();
    const ignoreZones = this.ignoreZones();
    const widget = this.widgetColors();
    const readings: EngineReadingView[] = [];

    // Alarms and zones for a reading on the layout show on that reading. A reading the layout
    // does not show (e.g. the compact strip) passes its state to its lamp instead (see READING_LAMP).
    const shownLamps = new Set<EngineIconKind>();
    const hiddenStates: Partial<Record<EngineIconKind, TState>> = {};
    const alarmState = (kind: EngineIconKind): TState | null =>
      mostSevereState(alarms.filter(a => a.kind === kind).map(a => a.state));

    // A reading never published is left out; one published with no reading now (null) shows "--".
    const reading = (kind: EngineReadingKind, key: string, raw: number | null | undefined, zoneState: TState | null | undefined): void => {
      if (raw === undefined) return;
      const { lamp, showsAlarms } = READING_LAMP[kind];
      const alarm = lamp && showsAlarms ? alarmState(lamp) : null;
      // An active alarm on the reading counts like its zone; the most severe one wins. Ignore zones
      // drops the Signal K zone state only: an active alarm always shows.
      const alerting = ignoreZones ? alarm : mostSevereState([zoneState ?? null, alarm]);
      if (!shown.includes(kind) || readings.length >= limit) {
        if (lamp && alerting) hiddenStates[lamp] = mostSevereState([hiddenStates[lamp] ?? null, alerting]) ?? undefined;
        return;
      }
      const fmt = this.format(kind, raw ?? 0, e);
      if (!fmt) return;
      const valueColor = resolveZoneAwareColor(alerting ?? (ignoreZones ? null : zoneState), widget.color, theme, false);
      const range = layout === 'classic' && fmt.range ? this.meta.scaleRange(enginePath(e.id, key), fmt.unitKey) ?? fmt.range : null;
      readings.push({
        kind,
        label: READING_LABELS[kind],
        valueText: raw == null ? '--' : fmt.text,
        unit: fmt.unit,
        valueColor,
        state: alerting ?? undefined,
        value: raw == null ? null : fmt.value,
        staleness: e.stale?.[key] ?? null,
        scale: range ? this.dialScale(e.id, key, fmt.unitKey, range, theme, ignoreZones, revision) : null
      });
      // The reading takes over its lamp only when it displays that lamp's alarm.
      if (lamp && showsAlarms && (!alarm || alerting)) shownLamps.add(lamp);
    };

    const coolant = WidgetEngineComponent.coolant(e);
    reading('oil', 'oilPressure', e.oilPressure, e.oilPressureState);
    reading('temp', coolant.key, coolant.value, coolant.state);
    reading('volts', 'alternatorVoltage', e.alternatorVoltage, e.alternatorVoltageState);
    reading('fuel', 'fuel.rate', e.fuelRate, e.fuelRateState);
    reading('load', 'engineLoad', e.engineLoad, e.engineLoadState);
    reading('hours', 'runTime', e.runTime, null);

    // A lamp is only lit while alerting, so it always takes its zone colour.
    const lamps: EngineLamp[] = [];
    for (const kind of LAMP_ORDER) {
      if (shownLamps.has(kind)) continue;
      const state = mostSevereState([alarmState(kind), hiddenStates[kind] ?? null]);
      if (state && theme) lamps.push({ kind, color: resolveZoneAwareColor(state, theme.zoneAlarm, theme, false) });
    }

    // Revs. Scale: the Signal K display range for revolutions, else the widget's maximum setting;
    // the dial ends exactly there, and the zones are drawn against the same maximum.
    const rpmPath = enginePath(e.id, 'revolutions');
    const rpm = e.revolutions != null ? this.units.convertToUnit('rpm', e.revolutions) : null;
    const rpmRange = this.meta.scaleRange(rpmPath, 'rpm');
    const rpmMax = rpmRange && rpmRange.max > 0 ? rpmRange.max : this.maxRpm();
    const rpmColor = resolveZoneAwareColor(e.revolutionsState, widget.color, theme, ignoreZones);

    const hours = e.runTime != null ? this.units.convertToUnit('Hours', e.runTime) : null;

    return {
      id: e.id,
      // Names live in Signal K: the display name set on the engine's revs, then its label, then the id.
      name: this.meta.deviceName(rpmPath, e.label, /^\d+$/.test(e.id) ? `Engine ${e.id}` : e.id),
      rpmText: rpm == null ? '--' : formatNumber(Math.round(rpm), 0),
      rpmStaleness: e.stale?.['revolutions'] ?? null,
      hoursStaleness: e.stale?.['runTime'] ?? null,
      rpmK: rpm == null ? null : rpm / 1000,
      rpmMaxK: rpmMax / 1000,
      rpmFraction: rpm == null ? 0 : clamp01(rpm / rpmMax),
      rpmColor,
      rpmDial: layout === 'classic' || layout === 'dial' ? this.rpmDial(e.id, rpmMax, theme, ignoreZones, revision) : NO_RPM_DIAL,
      // The revs zones as bands on the revs bar (columns and compact).
      rpmBands: layout === 'columns' || layout === 'compact' ? this.meta.zoneBands(rpmPath, rpmMax, theme, ignoreZones, 'rpm') : NO_BANDS,
      hoursText: layout === 'classic' && hours != null ? `${formatNumber(hours, 1)} ${this.units.getSymbol('Hours')}` : '',
      readings,
      lamps,
    };
  }

  /** Tachometer ticks and zones in thousands of rpm; the same object while its inputs do not change. */
  private rpmDial(engineId: string, rpmMax: number, theme: ITheme | null, ignoreZones: boolean, revision: number): EngineRpmDial {
    return this.dialParts.get(`${engineId}|revolutions`, [rpmMax, theme, ignoreZones, revision], () => {
      const scale = adjustLinearScaleAndMajorTicks(0, rpmMax / 1000);
      const zones = theme && !ignoreZones ? this.highlights(enginePath(engineId, 'revolutions'), 'rpm', 0, rpmMax, theme) : [];
      return {
        majorTicks: scale.majorTicks,
        minorTicks: scale.minorTicks ?? [],
        labelTicks: scale.labelTicks ?? scale.majorTicks,
        highlights: zones.map(h => ({ ...h, from: h.from / 1000, to: h.to / 1000 }))
      };
    });
  }

  /**
   * A small dial's scale: ends exactly at the range, with the shared tick rule (as the tachometer);
   * the same object while its inputs do not change.
   */
  private dialScale(
    engineId: string, key: string, unit: string, range: { min: number; max: number }, theme: ITheme | null, ignoreZones: boolean, revision: number
  ): EngineDialScale {
    return this.dialParts.get(`${engineId}|${key}`, [unit, range.min, range.max, theme, ignoreZones, revision], () => {
      const scale = adjustLinearScaleAndMajorTicks(range.min, range.max);
      return {
        min: scale.min,
        max: scale.max,
        majorTicks: scale.majorTicks,
        minorTicks: scale.minorTicks ?? [],
        highlights: theme && !ignoreZones ? this.highlights(enginePath(engineId, key), unit, scale.min, scale.max, theme) : []
      };
    });
  }

  /**
   * Display value and unit for a reading, in the user's default units, with the dial's default range
   * (used when Signal K sets no display range; none for readings never shown as a dial).
   */
  private format(kind: EngineReadingKind, raw: number, e: EngineSnapshot): { text: string; unit: string; value: number; unitKey: string; range: { min: number; max: number } | null } | null {
    const defaults = this.units.getDefaults();
    const convert = (unit: string) => this.units.convertToUnit(unit, raw);
    switch (kind) {
      case 'oil': {
        const unit = ['bar', 'psi', 'kPa'].includes(defaults['Pressure']) ? defaults['Pressure'] : 'bar';
        const v = convert(unit);
        if (v == null) return null;
        const range = { min: 0, max: unit === 'psi' ? 100 : unit === 'kPa' ? 600 : 6 };
        return { text: formatNumber(v, unit === 'bar' ? 1 : 0), unit: this.units.getSymbol(unit), value: v, unitKey: unit, range };
      }
      case 'temp': {
        const unit = defaults['Temperature'] === 'fahrenheit' ? 'fahrenheit' : 'celsius';
        const v = convert(unit);
        if (v == null) return null;
        const range = unit === 'fahrenheit' ? { min: 100, max: 250 } : { min: 40, max: 120 };
        return { text: formatNumber(v, 0), unit: this.units.getSymbol(unit), value: v, unitKey: unit, range };
      }
      case 'volts': {
        // Default range follows the system voltage: 12 V or 24 V.
        const range = raw > 18 ? { min: 20, max: 32 } : { min: 10, max: 16 };
        return { text: formatNumber(raw, 1), unit: this.units.getSymbol('V'), value: raw, unitKey: 'V', range };
      }
      case 'fuel': {
        // Fuel rate reads per hour: gallons when the Flow unit is in gallons, else litres.
        const unit = defaults['Flow'] === 'g/h' || defaults['Flow'] === 'g/min' ? 'g/h' : 'l/h';
        const v = convert(unit);
        if (v == null) return null;
        // Default range: grows with the highest rate seen (never shrinks back), in steps of 20 L/h or 5 gal/h.
        const step = unit === 'g/h' ? 5 : 20;
        const seen = this.units.convertToUnit(unit, e.fuelRateMax ?? raw) ?? v;
        const range = { min: 0, max: Math.max(step, Math.ceil((Math.max(seen, v) * 1.25) / step) * step) };
        return { text: formatNumber(v, 1), unit: this.units.getSymbol(unit), value: v, unitKey: unit, range };
      }
      case 'load': {
        const v = convert('percent');
        if (v == null) return null;
        return { text: formatNumber(v, 0), unit: this.units.getSymbol('percent'), value: v, unitKey: 'percent', range: null };
      }
      case 'hours': {
        const v = convert('Hours');
        if (v == null) return null;
        return { text: formatNumber(v, 0), unit: this.units.getSymbol('Hours'), value: v, unitKey: '', range: null };
      }
    }
  }

  private highlights(path: string, unit: string, min: number, max: number, theme: ITheme): IDataHighlight[] {
    const zones = this.pathMeta.get(path)?.zones as ISkZone[] | undefined;
    if (!Array.isArray(zones) || !zones.length) return [];
    return getHighlights(zones, theme, unit, this.units, min, max);
  }
}

const READING_LABELS: Record<EngineReadingKind, string> = {
  oil: 'Oil', temp: 'Coolant', volts: 'Volts', fuel: 'Fuel', load: 'Load', hours: 'Hours'
};

/**
 * The lamp each reading belongs to. A reading on the layout shows its lamp's alarms (and takes the
 * lamp over); a hidden one passes its zone state to the lamp. Load has no lamp of its own: a hidden
 * load passes its zone to the engine lamp, but a shown one does not display engine alarms.
 */
const READING_LAMP: Record<EngineReadingKind, { lamp: EngineIconKind | null; showsAlarms: boolean }> = {
  oil: { lamp: 'oil', showsAlarms: true },
  temp: { lamp: 'temp', showsAlarms: true },
  volts: { lamp: 'volts', showsAlarms: true },
  fuel: { lamp: 'fuel', showsAlarms: true },
  load: { lamp: 'engine', showsAlarms: false },
  hours: { lamp: null, showsAlarms: false },
};

const LAMP_ORDER: readonly EngineIconKind[] = ['oil', 'temp', 'volts', 'fuel', 'engine'];
const NO_RPM_DIAL: EngineRpmDial = { majorTicks: [], minorTicks: [], labelTicks: [], highlights: [] };
const NO_BANDS: ElectricalBand[] = [];

function enginePath(engineId: string, key: string): string {
  return `self.propulsion.${engineId}.${key}`;
}

/** Same engines with the same alarms (kind and state, in order). */
function sameAlarms(a: Record<string, EngineAlarm[]>, b: Record<string, EngineAlarm[]>): boolean {
  const ids = Object.keys(a);
  if (ids.length !== Object.keys(b).length) return false;
  return ids.every(id => {
    const x = a[id];
    const y = b[id];
    return !!y && x.length === y.length && x.every((alarm, i) => alarm.kind === y[i].kind && alarm.state === y[i].state);
  });
}

/** Engine ids in natural order (2 before 10). */
function compareIds(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

/** Values built once and kept while their dependencies (compared with Object.is) do not change. */
class Memo {
  private readonly entries = new Map<string, { deps: readonly unknown[]; value: unknown }>();

  public get<T>(key: string, deps: readonly unknown[], build: () => T): T {
    const hit = this.entries.get(key);
    if (hit && hit.deps.length === deps.length && hit.deps.every((d, i) => Object.is(d, deps[i]))) return hit.value as T;
    const value = build();
    this.entries.set(key, { deps, value });
    return value;
  }
}

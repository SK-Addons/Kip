import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import { type IUnitDefaults, UnitsService } from '../../core/data/units.service';
import { States, type TState } from '../../core/interfaces/signalk-interfaces';
import type { IDataHighlight } from '../../core/interfaces/widgets-interface';
import { type INotification, NotificationsService } from '../../core/notifications/notifications.service';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { adjustLinearScaleAndMajorTicks } from '../../core/utils/data-scales.util';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { zoneHighlights } from '../../core/utils/zones-highlight.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { type Reading, type ReadingRange, readingText } from '../../core/widget/widget-reading';
import { DEVICE_PATHS_KEY } from '../../widget-kit/devices/device-discovery';
import { type Device, type DeviceMetrics, deviceReadings } from '../../widget-kit/devices/device-readings';
import { clamp01, type ElectricalBand, titleCase } from '../../widget-kit/devices/electrical-format';
import { type DialNeedleStyle, SvgDialGaugeComponent } from '../../widget-kit/gauges/svg-dial-gauge/svg-dial-gauge.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { ENGINE_ICONS, type EngineIconKind, type EngineIconPart } from './engine-icons';
import { DEFAULT_CONFIG, type EngineLayout, PATHS } from './widget-engine.config';

/** The user's pressure unit when it suits an engine, else bar. */
const pressureUnit = (user: IUnitDefaults) => ['bar', 'psi', 'kPa'].includes(user['Pressure']) ? user['Pressure'] : 'bar';
const temperatureUnit = (user: IUnitDefaults) => user['Temperature'] === 'fahrenheit' ? 'fahrenheit' : 'celsius';
/** Fuel reads per hour: in gallons when the user's flow unit is, else in litres. */
const fuelUnit = (user: IUnitDefaults) => ['g/h', 'g/min'].includes(user['Flow']) ? 'g/h' : 'l/h';

/** What the widget shows of each engine (`propulsion.<id>`). */
const METRICS = {
  label: { path: 'label', type: 'text', descriptive: true },
  revs: { path: 'revolutions', unit: 'rpm' },
  oil: { path: 'oilPressure', unit: pressureUnit },
  coolant: { path: 'coolantTemperature', unit: temperatureUnit },
  temperature: { path: 'temperature', unit: temperatureUnit },
  volts: { path: 'alternatorVoltage', unit: 'V' },
  fuel: { path: 'fuel.rate', unit: fuelUnit },
  load: { path: 'engineLoad', unit: 'percent' },
  hours: { path: 'runTime', unit: 'Hours' }
} satisfies DeviceMetrics;

type Engine = Device<typeof METRICS>;

/** A reading beside the revs. */
type ReadingKind = 'oil' | 'temp' | 'volts' | 'fuel' | 'load' | 'hours';

/** The readings of each layout, in order. */
const LAYOUT_READINGS: Record<EngineLayout, readonly ReadingKind[]> = {
  dial: ['oil', 'temp', 'volts', 'fuel', 'load', 'hours'],
  columns: ['oil', 'temp', 'volts', 'fuel', 'hours'],
  compact: [],
  classic: ['oil', 'temp', 'volts', 'fuel']
};
const READING_LABELS: Record<ReadingKind, string> = {
  oil: 'Oil', temp: 'Coolant', volts: 'Volts', fuel: 'Fuel', load: 'Load', hours: 'Hours'
};
const READING_KINDS = Object.keys(READING_LABELS) as ReadingKind[];

/**
 * The lamp of each reading. A reading on the layout shows the alarms of its lamp, in its place; one that is not
 * passes its zone state to the lamp. The load has no lamp of its own: hidden, it passes its zone to the engine
 * lamp, but shown, it does not stand for the engine alarms.
 */
const READING_LAMP: Record<ReadingKind, { lamp: EngineIconKind | null; showsAlarms: boolean }> = {
  oil: { lamp: 'oil', showsAlarms: true },
  temp: { lamp: 'temp', showsAlarms: true },
  volts: { lamp: 'volts', showsAlarms: true },
  fuel: { lamp: 'fuel', showsAlarms: true },
  load: { lamp: 'engine', showsAlarms: false },
  hours: { lamp: null, showsAlarms: false }
};
const LAMP_ORDER: readonly EngineIconKind[] = ['oil', 'temp', 'volts', 'fuel', 'engine'];

/** The lamp of each on/off alarm. What only informs (preheat, neutral start) has none. */
const ALARM_LAMPS: ReadonlyMap<string, EngineIconKind> = new Map([
  ['lowOilPressure', 'oil'], ['lowOilLevel', 'oil'],
  ['overTemperature', 'temp'], ['lowCoolantLevel', 'temp'], ['waterFlow', 'temp'],
  ['lowSystemVoltage', 'volts'], ['chargeIndicator', 'volts'],
  ...['checkEngine', 'lowFuelPressure', 'waterInFuel', 'highBoostPressure', 'revLimitExceeded', 'eGRSystem', 'throttlePositionSensor',
    'emergencyStopMode', 'warningLevel1', 'warningLevel2', 'powerReduction', 'maintenanceNeeded', 'commError', 'shuttingDown'
  ].map(name => [name, 'engine'] as const)
]);

/** An active on/off alarm of an engine (`notifications.propulsion.<id>.<name>`). */
interface EngineAlarm {
  lamp: EngineIconKind;
  state: TState;
}

type AlarmsByEngine = Readonly<Record<string, readonly EngineAlarm[]>>;

/** A dial's scale: the same object until it changes, so the dial does not draw again. */
interface DialScale extends ReadingRange {
  majorTicks: number[];
  minorTicks: number[];
  labelTicks: number[];
  highlights: IDataHighlight[];
}

interface ReadingView {
  kind: ReadingKind;
  label: string;
  /** With the state of its alarms, when worse than its zone. */
  reading: Reading<number>;
  decimals: number;
  text: string;
  color: string;
  /** Classic layout only. */
  scale: DialScale | null;
}

interface EngineLamp {
  kind: EngineIconKind;
  color: string;
}

interface EngineView {
  id: string;
  name: string;
  revs: Reading<number>;
  revsText: string;
  revsColor: string;
  /** In thousands of rpm, as the tachometer. */
  revsK: number | null;
  revsPct: number;
  /** Tachometer, in thousands of rpm: classic and dial layouts only. */
  tach: DialScale | null;
  /** Zones on the revs bar: columns and compact layouts only. */
  bands: ElectricalBand[];
  hours: Reading<number>;
  readings: ReadingView[];
  lamps: EngineLamp[];
}

/** What the views take from the options, beside the readings. */
interface ViewOptions {
  layout: EngineLayout;
  /** Most readings an engine shows. */
  limit: number;
  maxRpm: number;
  units: IUnitDefaults;
}

/**
 * Panel of one or more engines: revs, oil pressure, coolant temperature, alternator voltage, fuel rate, load and
 * hours, in four layouts. What an engine does not send is left out. An on/off engine alarm lights a lamp only while
 * active, and only when no reading of the layout shows it.
 */
@Component({
  selector: 'widget-engine',
  templateUrl: './widget-engine.component.html',
  styleUrl: './widget-engine.component.scss',
  imports: [NgTemplateOutlet, StaleGroupDirective, StaleReadingDirective, SvgDialGaugeComponent, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetEngineComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG, PATHS);
  private readonly units = inject(UnitsService);
  private readonly engines = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().engine.trackedDevices));
  private readonly alarms = toSignal(
    inject(NotificationsService).observeNotifications().pipe(map(activeAlarms), distinctUntilChanged(sameAlarms)), { initialValue: {} as AlarmsByEngine }
  );
  /** Highest fuel rate seen per engine: the fuel dial grows with it and does not shrink back. */
  private readonly fuelPeaks = linkedSignal<readonly Engine[], ReadonlyMap<string, FuelPeak>>({
    source: this.engines,
    computation: (engines, previous) => keepFuelPeaks(engines, previous?.value ?? new Map())
  });
  private readonly scales = new Memo();

  protected readonly layout = computed<EngineLayout>(() => {
    const layout = this.config().engineLayout;
    return layout in LAYOUT_READINGS ? layout : 'classic';
  });
  /** The needles and bars move to a new value over (almost) one sample. */
  protected readonly dialAnimationMs = computed(() => Math.max(0, (this.config().paths?.[DEVICE_PATHS_KEY]?.sampleTime ?? 500) - 25));
  protected readonly dialShowBar = computed(() => this.config().engineShowBar !== false);
  protected readonly dialShowNeedle = computed(() => this.config().engineShowNeedle !== false);
  protected readonly dialNeedleStyle = computed<DialNeedleStyle>(() => {
    const style = this.config().engineNeedleStyle;
    return style === 'cursor' || style === 'pointer' ? style : 'floating';
  });
  private readonly maxRpm = computed(() => {
    const max = Number(this.config().engineMaxRpm);
    return Number.isFinite(max) && max > 0 ? Math.max(1000, max) : 4000;
  });
  protected readonly colorRole = computed(() => this.config().color);
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  /** Of the ring around the dials. */
  protected readonly dimColor = computed(() => paletteColorVar(this.colorRole(), 'dim'));
  /** By kind, as a string: the context of a template has no type. */
  protected readonly icons: Readonly<Record<string, EngineIconPart[]>> = ENGINE_ICONS;

  protected readonly views = computed(() => {
    const engines = this.engines();
    const layout = this.layout();
    const alarms = this.alarms();
    // Several engines in the classic layout: a tachometer each, and the first three readings they send.
    const limit = layout === 'classic' && engines.length > 1 ? 3 : Infinity;
    const options = { layout, limit, maxRpm: this.maxRpm(), units: this.units.getDefaults() };
    return engines.map(engine => this.engineView(engine, alarms[engine.id] ?? [], options));
  });
  /** Dials under each tachometer, as many as the engine that has the most: they all have the same size. */
  protected readonly smallDialSlots = computed(() => Math.max(1, ...this.views().map(view => view.readings.length)));
  /** One engine: the widget title names it. */
  protected readonly single = computed(() => this.views().length === 1);
  protected readonly title = computed(() => this.single() ? this.views()[0].name : 'Engines');
  /** Classic layout with one engine: its small dials, on each side of the tachometer. */
  protected readonly classicSides = computed(() => {
    if (!this.single()) return null;
    const { readings } = this.views()[0];
    const half = Math.ceil(readings.length / 2);
    return { left: readings.slice(0, half), right: readings.slice(half) };
  });

  private engineView(engine: Engine, alarms: readonly EngineAlarm[], options: ViewOptions): EngineView {
    const { layout, maxRpm } = options;
    const { revs, label, hours } = engine;
    const revsMax = revs.range && revs.range.max > 0 ? revs.range.max : maxRpm;
    const revsPct = revs.value === null ? 0 : clamp01(revs.value / revsMax) * 100;
    const onDial = layout === 'classic' || layout === 'dial';
    return {
      id: engine.id,
      // Names live in Signal K: the one set on the revs, then the one the engine sends.
      name: revs.displayName || label.value || (/^\d+$/.test(engine.id) ? `Engine ${engine.id}` : titleCase(engine.id)),
      revs,
      revsText: readingText(revs.value, 0),
      revsColor: colorOf(revs),
      revsK: revs.value === null ? null : revs.value / 1000,
      revsPct,
      tach: onDial ? this.tachScale(engine.id, revs, revsMax) : null,
      bands: onDial ? [] : zoneHighlights(revs.zones, 0, revsMax)
        .map(({ from, to, color }) => ({ left: from / revsMax * 100, width: (to - from) / revsMax * 100, color })),
      hours,
      ...this.readingsAndLamps(engine, alarms, options)
    };
  }

  /** The readings of the layout, and the lamps of what they do not show. */
  private readingsAndLamps(engine: Engine, alarms: readonly EngineAlarm[], { layout, limit, units }: ViewOptions): Pick<EngineView, 'readings' | 'lamps'> {
    const readings: ReadingView[] = [];
    const alarmState = (lamp: EngineIconKind) => mostSevereState(alarms.filter(alarm => alarm.lamp === lamp).map(alarm => alarm.state));
    const lampStates = new Map(LAMP_ORDER.map(lamp => [lamp, alarmState(lamp)]));

    for (const kind of READING_KINDS) {
      const reading = readingOfKind(engine, kind);
      if (!reading.received) continue;
      const { lamp, showsAlarms } = READING_LAMP[kind];
      const state = mostSevereState([reading.state, lamp && showsAlarms ? alarmState(lamp) : null]);
      const onLayout = LAYOUT_READINGS[layout].includes(kind) && readings.length < limit;
      if (lamp) {
        // The mask of a stale reading hides its colour: its lamp shows the state.
        if (!onLayout || reading.staleness.stale) lampStates.set(lamp, mostSevereState([lampStates.get(lamp), state]));
        else if (showsAlarms) lampStates.set(lamp, null);
      }
      if (!onLayout) continue;
      const shown = state ? { ...reading, state } : reading;
      const decimals = decimalsOf(kind, units);
      const range = layout === 'classic' ? reading.range ?? this.defaultRange(engine, kind, units) : null;
      readings.push({
        kind, label: READING_LABELS[kind], reading: shown, decimals,
        text: readingText(reading.value, decimals),
        color: colorOf(shown),
        scale: range && this.dialScale(`${engine.id}|${kind}`, range, reading.zones)
      });
    }
    const lamps = [...lampStates].flatMap(([kind, state]) => {
      const color = zoneColorVar(state);
      return color ? [{ kind, color }] : [];
    });
    return { readings, lamps };
  }

  /** The scale of a small dial when Signal K gives none; null for a reading that is never one. */
  private defaultRange(engine: Engine, kind: ReadingKind, units: IUnitDefaults): ReadingRange | null {
    switch (kind) {
      case 'oil': return { min: 0, max: { psi: 100, kPa: 600 }[pressureUnit(units)] ?? 6 };
      case 'temp': return temperatureUnit(units) === 'fahrenheit' ? { min: 100, max: 250 } : { min: 40, max: 120 };
      // A 12 V or a 24 V system.
      case 'volts': return (engine.volts.value ?? 0) > 18 ? { min: 20, max: 32 } : { min: 10, max: 16 };
      case 'fuel': {
        const step = fuelUnit(units) === 'g/h' ? 5 : 20;
        const peak = this.fuelPeaks().get(engine.id)?.max ?? 0;
        return { min: 0, max: Math.max(step, Math.ceil(peak * 1.25 / step) * step) };
      }
      default: return null;
    }
  }

  private dialScale(key: string, { min, max }: ReadingRange, zones: Reading['zones']): DialScale {
    return this.scales.get(key, [min, max, zones], () => scaleOf(min, max, zoneHighlights(zones, min, max)));
  }

  private tachScale(id: string, { zones }: Reading<number>, max: number): DialScale {
    return this.scales.get(`${id}|revs`, [max, zones], () => scaleOf(0, max / 1000,
      zoneHighlights(zones, 0, max).map(zone => ({ ...zone, from: zone.from / 1000, to: zone.to / 1000 }))));
  }
}

/** The highest rate, and the unit it is in: it starts again with another unit. */
interface FuelPeak {
  max: number;
  unit: string;
}

/** The peaks with the rates of now; the same map when none grew. */
function keepFuelPeaks(engines: readonly Engine[], peaks: ReadonlyMap<string, FuelPeak>): ReadonlyMap<string, FuelPeak> {
  const grown = engines.flatMap(({ id, fuel: { value: max, unit } }): [string, FuelPeak][] => {
    const peak = peaks.get(id);
    return max !== null && (peak?.unit !== unit || max > peak.max) ? [[id, { max, unit }]] : [];
  });
  return grown.length ? new Map([...peaks, ...grown]) : peaks;
}

/**
 * The coolant is `coolantTemperature` once the engine sends it, be it stale or empty: `temperature` is of the
 * engine, not the same thing.
 */
function readingOfKind(engine: Engine, kind: ReadingKind): Reading<number> {
  if (kind === 'temp') return engine.coolant.received ? engine.coolant : engine.temperature;
  return engine[kind];
}

function decimalsOf(kind: ReadingKind, units: IUnitDefaults): number {
  if (kind === 'oil') return pressureUnit(units) === 'bar' ? 1 : 0;
  return kind === 'volts' || kind === 'fuel' ? 1 : 0;
}

/** The zone's colour, else the widget's. */
const colorOf = (reading: Reading): string => zoneColorVar(reading.state) ?? 'var(--value-color)';

function scaleOf(from: number, to: number, highlights: IDataHighlight[]): DialScale {
  const { min, max, majorTicks, minorTicks, labelTicks } = adjustLinearScaleAndMajorTicks(from, to);
  return { min, max, majorTicks, minorTicks: minorTicks ?? [], labelTicks: labelTicks ?? majorTicks, highlights };
}

/** The active on/off alarms of the engines of this boat, by engine. */
function activeAlarms(notifications: INotification[]): AlarmsByEngine {
  const alarms: Record<string, EngineAlarm[]> = {};
  for (const { context, path, value } of notifications) {
    const [, id, name] = /^notifications\.propulsion\.([^.]+)\.([^.]+)$/.exec(path ?? '') ?? [];
    const lamp = ALARM_LAMPS.get(name);
    const state = value?.state as TState | undefined;
    if (context !== 'self' || !lamp || !state || state === States.Normal || state === States.Nominal) continue;
    (alarms[id] ??= []).push({ lamp, state });
  }
  return alarms;
}

function sameAlarms(a: AlarmsByEngine, b: AlarmsByEngine): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Values made once, and kept until what they are made from changes. */
class Memo {
  private readonly entries = new Map<string, { from: readonly unknown[]; value: unknown }>();

  public get<T>(key: string, from: readonly unknown[], make: () => T): T {
    const entry = this.entries.get(key);
    if (entry && entry.from.every((item, i) => Object.is(item, from[i]))) return entry.value as T;
    const value = make();
    this.entries.set(key, { from, value });
    return value;
  }
}

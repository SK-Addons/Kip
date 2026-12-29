import { Component, computed, inject, input } from '@angular/core';
import type { ITheme } from '../../core/theme/theme.service';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { formatNumber } from '../../core/utils/number-format.util';
import { trackedDeviceIds } from '../../core/utils/tracked-devices.util';
import { mostSevereState } from '../../core/utils/zone-state.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { combine, firstLive, holdsFor, NO_READING, offZero, type Reading, readingText } from '../../core/widget/widget-reading';
import { chargeStageStep } from '../../widget-kit/devices/charge-stage';
import { type Device, type DeviceMetrics, deviceReadings, powerFrom } from '../../widget-kit/devices/device-readings';
import { autoScale, clamp01, type ElectricalBand, positiveOrNull, ratingOf, titleCase, zoneBands } from '../../widget-kit/devices/electrical-format';
import { highestSeen } from '../../widget-kit/devices/highest-seen';
import { type WidgetDetail, WidgetDetailsComponent } from '../../widget-kit/layout/widget-details/widget-details.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { WidgetValueComponent } from '../../widget-kit/layout/widget-value/widget-value.component';
import { StaleGroupDirective } from '../../widget-kit/stale/stale-group.directive';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { DEFAULT_CONFIG, PATHS } from './widget-inverter.config';

/**
 * What the widget shows of each inverter. Victron units send `acout.*` and `acin.*`; the Signal K specification,
 * NMEA 2000 and VE.Direct have the output in `ac.*`, and some devices use the short names `ac.voltage` and `ac.power`.
 */
const METRICS = {
  name: { path: 'name', type: 'text', descriptive: true },
  mode: { path: ['inverterMode', 'mode'], type: 'text' },
  dcVoltage: { path: 'dc.voltage', unit: 'V' },
  dcCurrent: { path: 'dc.current', unit: 'A' },
  voltage: { path: ['acout.voltage', 'ac.lineNeutralVoltage', 'ac.voltage'], unit: 'V' },
  current: { path: ['acout.current', 'ac.current'], unit: 'A' },
  frequency: { path: ['acout.frequency', 'ac.frequency'], unit: 'Hz' },
  power: { path: ['acout.power', 'ac.realPower', 'ac.power'], unit: 'W' },
  shoreVoltage: { path: 'acin.voltage', unit: 'V' },
  shoreCurrent: { path: 'acin.current', unit: 'A' },
  shoreLimit: { path: ['acin.1.currentLimit', 'acin.currentLimit'], unit: 'A', descriptive: true },
  shoreAvailable: { path: 'acState.acIn1Available', type: 'flag' },
  shoreIgnored: { path: 'acState.ignoreAcIn1.state', type: 'flag' },
  temperature: { path: 'temperature', userUnit: 'Temperature' }
} satisfies DeviceMetrics;

/** The battery side of an inverter/charger that sends it as the charger of the same id (Victron Multis). */
const CHARGER_METRICS = {
  voltage: { path: 'voltage', unit: 'V' },
  current: { path: 'current', unit: 'A' },
  power: { path: 'power', unit: 'W' },
  soc: { path: 'capacity.stateOfCharge', unit: 'percent' }
} satisfies DeviceMetrics;

/** An AC-coupled PV inverter: its total, or its lines. */
const PV_METRICS = {
  total: { path: 'power', unit: 'W' },
  l1: { path: 'l1.power', unit: 'W' },
  l2: { path: 'l2.power', unit: 'W' },
  l3: { path: 'l3.power', unit: 'W' }
} satisfies DeviceMetrics;

type Inverter = Device<typeof METRICS>;
type Charger = Device<typeof CHARGER_METRICS>;
type PvInverter = Device<typeof PV_METRICS>;

/** Below this, there is no AC. */
const OFF_VOLTS = 50;
/** A smaller power or current coming back is no flow: the arrow does not flicker around zero. */
const FEED_IN_W = 20;
const FEED_IN_A = 0.2;
/** The same without PV data: at idle, inverter/chargers read a few tens of watts on each side of zero. */
const FEED_IN_NO_PV_W = 100;
/** Below this, the AC PV does not produce. */
const PV_PRODUCING_W = 20;

/** A bar with its label and text: output, shore or AC PV. */
interface BarView {
  label: string;
  /** What it shows, for the stale mask. */
  reading: Reading;
  text: string;
  pct: number;
  color: string;
  bands: ElectricalBand[];
  /** Greyed out: not connected, or not producing. */
  idle: boolean;
}

/** An inverter as the flow and the rows show it. */
interface InverterView extends Pick<Inverter, 'id' | 'voltage' | 'frequency' | 'temperature'> {
  name: string;
  /** No AC output. */
  off: boolean;
  /** In the most severe zone of the output. */
  power: Reading<number>;
  batteryVoltage: Reading<number>;
  batteryDetails: WidgetDetail[];
  /** The battery takes current. */
  charging: boolean;
  /** Power comes back from the AC output (AC-coupled PV). */
  feedingIn: boolean;
  bars: BarView[];
  stateText: string;
  stateColor: string;
  /** What the state comes from, for the stale mask. */
  state: Reading<unknown>;
}

/**
 * Inverters and inverter/chargers: battery, AC power out, the output against its rating, the shore input, AC-coupled
 * PV, temperature and mode, as a flow (battery, power, AC out) or in rows.
 */
@Component({
  selector: 'widget-inverter',
  templateUrl: './widget-inverter.component.html',
  styleUrl: './widget-inverter.component.scss',
  imports: [StaleGroupDirective, StaleReadingDirective, WidgetDetailsComponent, WidgetLayoutComponent, WidgetValueComponent]
})
export class WidgetInverterComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly inverters = deviceReadings(PATHS, METRICS, () => trackedDeviceIds(this.config().inverter?.trackedDevices));
  /** Of the inverters shown only: a charger alone is no inverter. */
  private readonly chargers = deviceReadings(PATHS, CHARGER_METRICS, () => {
    const ids = this.inverters().map(inverter => inverter.id);
    return ids.length ? ids : null;
  }, { key: 'chargers' });

  private readonly showPv = computed(() => this.config().inverterShowAcPv === true);
  private readonly pvInverter = deviceReadings(PATHS, PV_METRICS, () => this.showPv() ? [] : null, { key: 'pvInverter' });
  private readonly pvInverters = deviceReadings(PATHS, PV_METRICS, () => this.showPv() ? [] : null, { key: 'pvInverters' });
  /** The AC PV of the path the user set. */
  private readonly pvOfPath = inject(WidgetDataDirective).reading<number>('acPvPower');
  /** The AC PV of the boat: of the path the user set, else of all the PV inverters. */
  private readonly pv = computed(() => {
    if (!this.showPv()) return NO_READING;
    return this.config().paths?.['acPvPower']?.path?.trim() ? this.pvOfPath() : totalPv([...this.pvInverter(), ...this.pvInverters()]);
  });

  private readonly highest = highestSeen(() => [
    ['pv', this.pv()] as const,
    ...this.inverters().flatMap(({ id, current, shoreCurrent }) => [[`${id}.out`, current], [`${id}.in`, shoreCurrent]] as const)
  ]);

  protected readonly layout = computed(() => this.config().inverterLayout === 'rows' ? 'rows' : 'flow');
  protected readonly colorRole = computed(() => this.config().color ?? 'blue');
  /** Colour of the power and bars. */
  protected readonly color = computed(() => paletteColorVar(this.colorRole()));
  protected readonly views = computed(() => {
    const chargers = new Map(this.chargers().map(charger => [charger.id, charger]));
    // Nothing says which inverter the AC PV is on: it is on the first one only.
    return this.inverters().filter(hasReadings)
      .map((inverter, index) => this.inverterView(inverter, chargers.get(inverter.id), index === 0 ? this.pv() : NO_READING));
  });

  private inverterView(inverter: Inverter, charger: Charger | undefined, pv: Reading<number>): InverterView {
    const { voltage, current, mode } = inverter;
    const sentOrWorkedOut = firstLive(inverter.power, powerFrom(voltage, current));
    const says = [/^(off|standby)/i.test(mode.value ?? '') ? mode : null, isLow(voltage) ? voltage : null];
    const offCause = says.find(reading => reading && holdsFor(reading, [sentOrWorkedOut, voltage, current])) ?? null;
    const off = offCause !== null;
    const power = offCause ? offZero(sentOrWorkedOut, offCause) : sentOrWorkedOut;
    const outputState = mostSevereState([voltage, current, inverter.power, mode].map(reading => reading.state));

    // The battery side: of the inverter, else of its charger half.
    const batteryVoltage = firstLive(inverter.dcVoltage, charger?.voltage ?? NO_READING);
    const batteryCurrent = firstLive(inverter.dcCurrent, charger?.current ?? NO_READING);
    const batteryPower = firstLive(powerFrom(batteryVoltage, batteryCurrent), charger?.power ?? NO_READING);
    const modeText = titleCase(mode.value ?? '');
    return {
      ...inverter,
      name: inverter.current.displayName || inverter.name.value || titleCase(inverter.id),
      off,
      power: off ? power : { ...power, state: outputState },
      batteryVoltage,
      batteryDetails: [
        { reading: charger?.soc ?? NO_READING, decimals: 0 },
        { reading: batteryCurrent, decimals: 1 },
        { reading: combine([batteryPower], Math.abs, 'W'), decimals: 0 }
      ],
      charging: (batteryCurrent.value ?? 0) > 0.2,
      feedingIn: isFeedingIn(sentOrWorkedOut.value, current.value, pv.value),
      bars: [this.outputBar(inverter, power, off), this.shoreBar(inverter), this.pvBar(pv)].filter(bar => bar !== null),
      stateText: modeText || (off ? 'Off' : ''),
      stateColor: modeColor(modeText),
      state: modeText ? mode : voltage
    };
  }

  /**
   * The load. With a rating in watts, the power against it; else the current, against the range of Signal K or
   * the highest seen. A load is never below zero, and is zero while off.
   */
  private outputBar({ id, current, power: sentPower }: Inverter, power: Reading<number>, off: boolean): BarView | null {
    const load = ({ value }: Reading<number>) => value === null ? null : off ? 0 : Math.max(0, value);
    const bar = { label: 'Output', color: colorOf(current), idle: false };
    const watts = ratingOf(sentPower, this.config().inverterRatedPowerW);
    if (watts !== null) {
      return {
        ...bar, reading: power, text: `${readingText(load(power), 0)} / ${formatNumber(watts, 0)} W`, pct: percentOf(load(power), watts), bands: []
      };
    }
    if (current.value === null) return null;
    const rating = ratingOf(current);
    const max = rating ?? autoScale(this.highest(`${id}.out`), 5);
    return {
      ...bar, reading: current, text: ampsText(load(current), rating), pct: percentOf(load(current), max), bands: zoneBands(current, max)
    };
  }

  /** The shore input against its current limit, else the highest seen; none for a unit without an input. */
  private shoreBar(inverter: Inverter): BarView | null {
    const { id, shoreVoltage: voltage, shoreCurrent: current, shoreAvailable: available, shoreIgnored: ignored } = inverter;
    if (voltage.value === null && current.value === null && available.value === null) return null;
    const bar = { label: 'Shore', color: colorOf(current), bands: [] };
    // An input the inverter is set to ignore is as good as not connected.
    const says = [available.value === false ? available : null, ignored.value === true ? ignored : null, isLow(voltage) ? voltage : null];
    const cut = says.find(reading => reading && holdsFor(reading, [voltage, current]));
    if (cut) return { ...bar, reading: { ...voltage, staleness: cut.staleness, received: true }, text: 'Not connected', pct: 0, idle: true };
    const limit = positiveOrNull(inverter.shoreLimit.value);
    return {
      ...bar, reading: current, idle: false, text: current.value === null ? '--' : ampsText(current.value, limit),
      pct: percentOf(current.value, limit ?? autoScale(this.highest(`${id}.in`), 5))
    };
  }

  /** The AC PV against its rating, else the highest seen. */
  private pvBar(pv: Reading<number>): BarView | null {
    if (pv.value === null) return null;
    const rating = ratingOf(pv, this.config().inverterPvRatedPowerW);
    return {
      label: 'AC PV', reading: pv, color: 'var(--value-color)', bands: [], idle: pv.value <= PV_PRODUCING_W,
      text: `${formatNumber(pv.value, 0)}${rating === null ? '' : ` / ${formatNumber(rating, 0)}`} W`,
      pct: percentOf(pv.value, rating ?? autoScale(this.highest('pv'), 100))
    };
  }
}

const isLow = ({ value }: Reading<number>): boolean => value !== null && value < OFF_VOLTS;

/** An inverter shows once it has sent something to draw, even with no value now. */
function hasReadings({ dcVoltage, voltage, current, power, shoreVoltage }: Inverter): boolean {
  return [dcVoltage, voltage, current, power, shoreVoltage].some(reading => reading.received);
}

/**
 * Whether power comes back from the AC output. A clearly negative output always says so. A small one does only while
 * the PV produces: PV data can confirm it, never hide it, since its meter may be wrong.
 */
function isFeedingIn(watts: number | null, amps: number | null, pvWatts: number | null): boolean {
  if (watts === null) return amps !== null && amps < -FEED_IN_A;
  return watts < -FEED_IN_NO_PV_W || (watts < -FEED_IN_W && (pvWatts ?? 0) > PV_PRODUCING_W);
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

/** The sum of the readings that have a value, with the sum of all their ranges: a line without a value now keeps its rating. */
function sumOf(readings: readonly Reading<number>[]): Reading<number> {
  const withValue = readings.filter(reading => reading.value !== null);
  if (!withValue.length) return NO_READING;
  const max = sum(readings.map(reading => reading.range?.max ?? 0));
  return { ...combine<number[], number>(withValue, (...values) => sum(values), 'W'), range: max > 0 ? { min: 0, max } : null };
}

/** The power of all the PV inverters. One found under both roots counts once. */
function totalPv(inverters: readonly PvInverter[]): Reading<number> {
  const byId = new Map(inverters.map(inverter => [inverter.id, inverter]));
  return sumOf([...byId.values()].map(({ total, l1, l2, l3 }) => {
    const lines = sumOf([l1, l2, l3]);
    const power = firstLive(total, lines);
    return { ...power, range: total.range ?? lines.range };
  }));
}

const percentOf = (value: number | null, max: number): number => clamp01((value ?? 0) / max) * 100;

/** `3.1 / 13 A`, or `3.1 A` without a limit. */
function ampsText(amps: number | null, limit: number | null): string {
  return `${readingText(amps, 1)}${limit === null ? '' : ` / ${formatNumber(limit, limit < 10 ? 1 : 0)}`} A`;
}

/** The zone's colour, else the widget's. */
const colorOf = (reading: Reading): string => zoneColorVar(reading.state) ?? 'var(--value-color)';

/** Of the mode: a fault in the alarm colour, charging in green, the rest muted. */
function modeColor(mode: string): string {
  if (/fault|error|alarm|overload/i.test(mode)) return 'var(--kip-zone-alarm-color)';
  return chargeStageStep(mode) >= 0 || /charg/i.test(mode) ? paletteColorVar('green') : 'var(--kip-contrast-dim-color)';
}

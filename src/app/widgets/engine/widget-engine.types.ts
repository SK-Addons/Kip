import type { TState } from '../../core/interfaces/signalk-interfaces';
import type { IPathStaleness } from '../../core/data/data.service';
import type { StaleByKey } from '../../widget-kit/stale/stale-reading';
import type { IDataHighlight } from '../../core/interfaces/widgets-interface';
import type { ElectricalBand } from '../../widget-kit/devices/electrical-format';
import type { EngineIconKind } from './engine-icons';

/** Raw values for one engine (Signal K `propulsion.<id>`), in SI units, with each reading's zone state. */
export interface EngineSnapshot {
  id: string;
  label?: string | null;
  /** Hz */
  revolutions?: number | null;
  revolutionsState?: TState | null;
  /** Pa */
  oilPressure?: number | null;
  oilPressureState?: TState | null;
  /** K: the Coolant reading shows `coolantTemperature`, or `temperature` when coolant is not published. */
  temperature?: number | null;
  temperatureState?: TState | null;
  coolantTemperature?: number | null;
  coolantTemperatureState?: TState | null;
  /** V */
  alternatorVoltage?: number | null;
  alternatorVoltageState?: TState | null;
  /** m3/s */
  fuelRate?: number | null;
  fuelRateState?: TState | null;
  /** Highest fuel rate seen, m3/s: the fallback fuel dial grows to it and does not shrink back. */
  fuelRateMax?: number | null;
  /** ratio 0-1 */
  engineLoad?: number | null;
  engineLoadState?: TState | null;
  /** s */
  runTime?: number | null;
  /** Readings Signal K declared stale, by path key; their values above are the last good ones. */
  stale?: StaleByKey;
}

/** Readings that can appear on a layout. Revs are always shown. */
export type EngineReadingKind = 'oil' | 'temp' | 'volts' | 'fuel' | 'load' | 'hours';

/** An active on/off engine alarm (Signal K `notifications.propulsion.<id>.<name>`). */
export interface EngineAlarm {
  /** Lamp it lights, and the reading it belongs to when that reading is on the layout. */
  kind: EngineIconKind;
  state: TState;
}

/** An alarm lamp: an engine icon in its zone colour. */
export interface EngineLamp {
  kind: EngineIconKind;
  color: string;
}

/**
 * A small dial's scale in display units (classic layout): the Signal K display range, else a
 * default. Kept as the same object while its inputs do not change, so the dial keeps its geometry.
 */
export interface EngineDialScale {
  min: number;
  max: number;
  majorTicks: number[];
  minorTicks: number[];
  highlights: IDataHighlight[];
}

/** One reading as displayed. */
export interface EngineReadingView {
  kind: EngineReadingKind;
  label: string;
  valueText: string;
  unit: string;
  /** Value, bar and needle colour: the zone colour in a zone, else the widget colour. */
  valueColor: string;
  /** Alerting state (zone or matching alarm), when any. */
  state?: TState;
  /** Value in display units; null when the path has no reading now. */
  value: number | null;
  /** Set while Signal K declares the reading stale: the value is the last good one, shown under a mask. */
  staleness: IPathStaleness | null;
  /** Dial scale: classic layout only, else null. */
  scale: EngineDialScale | null;
}

/**
 * Tachometer scale in thousands of rpm (classic and dial layouts). Kept as the same object while
 * its inputs do not change, so the dial keeps its geometry.
 */
export interface EngineRpmDial {
  majorTicks: number[];
  minorTicks: number[];
  labelTicks: number[];
  highlights: IDataHighlight[];
}

/** One engine as displayed. */
export interface EngineView {
  id: string;
  name: string;
  rpmText: string;
  /** Set while the revs are stale (last good value shown under a mask). */
  rpmStaleness: IPathStaleness | null;
  /** Revs in thousands, for the tachometer scale. */
  rpmK: number | null;
  /** Tachometer scale in thousands of rpm: Signal K display range, else the widget setting. */
  rpmMaxK: number;
  rpmFraction: number;
  /** Revs value, bar and needle colour: the zone colour in a zone, else the widget colour. */
  rpmColor: string;
  /** Tachometer ticks and zones (classic and dial layouts; empty on the others). */
  rpmDial: EngineRpmDial;
  /** Zone bands on the revs bar, in percent of its length (columns and compact layouts; empty on the others). */
  rpmBands: ElectricalBand[];
  /** Hour meter on the tachometer (classic layout; empty on the others). */
  hoursText: string;
  /** Set while the hours are stale (last good value shown under a mask). */
  hoursStaleness: IPathStaleness | null;
  readings: EngineReadingView[];
  /** Lit lamps: active alarms not already shown by a live reading on this layout. */
  lamps: EngineLamp[];
}

import type { TState } from '../../core/interfaces/signalk-interfaces';
import type { IDataHighlight } from '../../core/interfaces/widgets-interface';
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
}

/** Readings that can appear on a layout. Revs are always shown. */
export type EngineReadingKind = 'oil' | 'temp' | 'volts' | 'fuel' | 'load' | 'hours';

/** An active on/off engine alarm (Signal K `notifications.propulsion.<id>.<name>`). */
export interface EngineAlarm {
  name: string;
  /** Lamp it lights, and the reading it belongs to when that reading is on the layout. */
  kind: EngineIconKind;
  state: TState;
}

/** An alarm lamp: an engine icon in its zone colour. */
export interface EngineLamp {
  kind: EngineIconKind;
  color: string;
}

/** One reading as displayed. */
export interface EngineReadingView {
  kind: EngineReadingKind;
  label: string;
  valueText: string;
  unit: string;
  /** Value, bar and needle colour: the zone colour in a zone, else the widget colour. */
  valueColor: string;
  /** Unit colour: one tone lower than the value. */
  unitColor: string;
  /** Alerting state (zone or matching alarm), when any. */
  state?: TState;
  /** Dial scale in display units (classic layout). */
  value: number;
  min: number;
  max: number;
  majorTicks: number[];
  minorTicks: number[];
  highlights: IDataHighlight[];
}

/** One engine as displayed. */
export interface EngineView {
  id: string;
  name: string;
  rpmText: string;
  /** Revs in thousands, for the tachometer scale. */
  rpmK: number;
  /** Tachometer scale in thousands of rpm: Signal K display range, else the widget setting. */
  rpmMaxK: number;
  rpmTicks: number[];
  rpmMinorTicks: number[];
  rpmLabelTicks: number[];
  rpmFraction: number;
  /** Revs value, bar and needle colour: the zone colour in a zone, else the widget colour. */
  rpmColor: string;
  rpmUnitColor: string;
  rpmHighlights: IDataHighlight[];
  /** Zone bands on the revs bar, in percent of its length. */
  rpmBands: { left: number; width: number; color: string }[];
  hoursText: string;
  readings: EngineReadingView[];
  /** Lit lamps: active alarms not already shown by a reading on this layout. */
  lamps: EngineLamp[];
}

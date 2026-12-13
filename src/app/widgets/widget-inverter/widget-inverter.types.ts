import type { TState } from '../../core/interfaces/signalk-interfaces';
import type { ElectricalBand } from '../shared/electrical-format';
import type { RawReadings } from '../shared/electrical-meta';

/** Raw values for one inverter or inverter/charger (Signal K `electrical.inverters.<id>`), in SI units. */
export interface InverterSnapshot {
  id: string;
  /** Every Signal K reading as received, per key; the fields below read from them (see ValueAliases). */
  readings: RawReadings;
  name?: string | null;
  /** inverterMode, else mode, e.g. "inverting", "charging", "passthrough", "off" */
  mode?: string | null;
  modeState?: TState | null;

  // DC side (the battery)
  dcVoltage?: number | null;
  dcVoltageState?: TState | null;
  /** A; negative while the inverter draws from the battery on some devices */
  dcCurrent?: number | null;
  dcCurrentState?: TState | null;

  // AC output: each reading from `acout.*`, else from the plain `ac.*` some devices publish
  acOutVoltage?: number | null;
  acOutVoltageState?: TState | null;
  acOutCurrent?: number | null;
  acOutCurrentState?: TState | null;
  acOutFrequency?: number | null;
  acOutPower?: number | null;
  acOutPowerState?: TState | null;
  /** Full path of the output current, for its display range (the inverter's rating) and zones. */
  acOutCurrentPath?: string;
  /** Full path of the output power, for its display range (the inverter's rating in W). */
  acOutPowerPath?: string;

  // AC input (shore or generator through an inverter/charger)
  acInVoltage?: number | null;
  acInCurrent?: number | null;
  acInCurrentState?: TState | null;
  /** A; the shore current limit set on the inverter/charger: `acin.1.currentLimit`, else `acin.currentLimit` */
  acInCurrentLimit?: number | null;
  acInAvailable?: boolean | null;
  /** acState.ignoreAcIn1.state: the inverter is set to ignore AC input 1. */
  acInIgnored?: boolean | null;

  /** K */
  temperature?: number | null;
  temperatureState?: TState | null;

  // Battery side from the charger half of an inverter/charger (`electrical.chargers.<same id>`), for
  // devices such as Victron Multis that publish their DC side there rather than under dc.*.
  chgVoltage?: number | null;
  /** A; positive while charging the battery */
  chgCurrent?: number | null;
  /** W */
  chgPower?: number | null;
  /** ratio 0-1 */
  soc?: number | null;
}

/** One inverter as displayed. */
export interface InverterView {
  id: string;
  name: string;
  /** No AC output: the inverter is off or idle. */
  off: boolean;
  powerText: string;
  powerUnit: string;
  /** Battery side: "12.8 V" */
  dcMain: string;
  /** Battery details as separate readings ("52%", "−58 A", "742 W"), so the flow wraps between them, never inside one. */
  dcParts: string[];
  /** The battery is taking current: the flow arrow points into the battery. */
  charging: boolean;
  /** Power is flowing back in from the AC output (AC-coupled PV): the AC arrow points at the inverter. */
  feedingIn: boolean;
  /** Output side: "230 V" and "50.0 Hz" */
  acMain: string;
  acSub: string;
  /** Output load: power against the rating in W (Signal K's range on acout.power, else the widget's)
   *  ("710 / 3,000 W", "-- / 3,000 W" without a power reading), else current against the rating in
   *  Signal K ("3.1 / 13 A"), else current alone. Reads 0 while the inverter is off, like the bar. */
  loadText: string;
  fraction: number;
  barColor: string;
  bands: ElectricalBand[];
  /** Shore input bar, when the unit has one. */
  shore: InverterShoreView | null;
  /** AC-coupled PV bar, when Signal K publishes a PV inverter; on the first inverter only. */
  pv: InverterPvView | null;
  temperatureText: string;
  /** Temperature colour: the zone colour while in a zone, else dim. */
  temperatureColor: string;
  /** Battery reading colour: the zone colour while its voltage or current is in a zone. */
  dcColor: string;
  /** Power colour: the zone colour while an output reading is in a zone, dim when off. */
  valueColor: string;
  /** Units, one tone below the value. */
  unitColor: string;
  /** Status text: the inverter mode, else 'Off'. */
  stateText: string;
  stateColor: string;
}

/** The shore input of an inverter/charger, as a bar against its shore current limit. */
export interface InverterShoreView {
  connected: boolean;
  /** "6.2 / 16 A", or "Not connected" */
  text: string;
  fraction: number;
  barColor: string;
}

/** AC-coupled PV (Signal K `electrical.pvinverter.*`), as a bar against its rating. */
export interface InverterPvView {
  producing: boolean;
  /** "320 / 600 W", or "320 W" with no rating */
  text: string;
  fraction: number;
}

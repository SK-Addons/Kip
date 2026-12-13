import type { TState } from '../../core/interfaces/signalk-interfaces';

export type AcLine = 'line1' | 'line2' | 'line3';

/** One line (phase) of an AC source, in SI units. */
export interface AcLineSnapshot {
  /** V */
  voltage?: number | null;
  voltageState?: TState | null;
  /** A */
  current?: number | null;
  currentState?: TState | null;
  /** Hz */
  frequency?: number | null;
  frequencyState?: TState | null;
  /** W */
  realPower?: number | null;
  /** Full Signal K path of this line's current, for its display range and zones. */
  currentPath?: string;
}

/** Raw values for one AC source (Signal K `electrical.ac.<id>`): shore, generator, inverter output. */
export interface AcSnapshot {
  id: string;
  name?: string | null;
  mode?: string | null;
  /** Zone state Signal K sets on the mode (e.g. a fault), counted with the readings' states. */
  modeState?: TState | null;
  /** The source numbers its phases from 0 (phase.0/1/2): set once a phase "0" is seen. */
  zeroBasedPhases?: boolean;
  /** W, from `total.realPower` when the device publishes it. */
  totalPower?: number | null;
  lines: Partial<Record<AcLine, AcLineSnapshot>>;
}

/** A zone band on a current bar, in percent of its length. */
export interface AcBand {
  left: number;
  width: number;
  color: string;
}

/** One line as displayed (three-phase sources show L1, L2, L3). */
export interface AcLineView {
  label: string;
  voltageText: string;
  currentText: string;
  /** Current against the line's limit, 0-1. */
  fraction: number;
  barColor: string;
  bands: AcBand[];
}

/** One AC source as displayed. */
export interface AcView {
  id: string;
  name: string;
  /** No supply: voltage reported but below 50 V. */
  off: boolean;
  powerText: string;
  powerUnit: string;
  /** Current of the single line, or of the busiest line on a multi-phase source. */
  currentText: string;
  /** "16 A" when Signal K gives the current a display range, else empty. */
  limitText: string;
  voltageText: string;
  frequencyText: string;
  multiPhase: boolean;
  lines: AcLineView[];
  /** The busiest line's bar: fraction, colour and zone bands. */
  fraction: number;
  barColor: string;
  bands: AcBand[];
  /** Power / current colour: the zone colour while a reading is in a zone, dim when off. */
  valueColor: string;
  /** Units, one tone below the value. */
  unitColor: string;
  inZone: boolean;
  /** Status text: 'Off' with no supply, else the mode Signal K reports (Charging, Inverting...). */
  stateText: string;
}

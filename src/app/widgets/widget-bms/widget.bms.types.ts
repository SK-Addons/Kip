import type { TState } from '../../core/interfaces/signalk-interfaces';
import type { IElectricalTopologySnapshotCore } from '../../core/contracts/electrical-topology-card.contract';
export type {
  BmsBankConnectionMode,
  BmsBankConfig,
  BmsWidgetConfig,
  ElectricalGroupConfig,
  ElectricalCardModeConfig
} from '../../core/interfaces/widgets-interface';

export interface BmsBatterySnapshot extends IElectricalTopologySnapshotCore {
  chemistry?: string | null;
  temperature?: number | null;
  temperatureState?: TState | null;
  voltageState?: TState | null;
  capacityRemaining?: number | null;
  capacityNominal?: number | null;
  capacityActual?: number | null;
  stateOfCharge?: number | null;
  timeRemaining?: number | null;
  currentState?: TState | null;
  stateOfChargeState?: TState | null;
}

export interface BmsBankSummary {
  id: string;
  name: string;
  batteryIds: string[];
  totalCurrent: number | null;
  totalPower: number | null;
  avgSoc: number | null;
  remainingCapacity: number | null;
  timeRemaining: number | null;
  /** A member's voltage while one is in a zone (series banks have no single voltage), else null. */
  voltage: number | null;
  /** Temperature (kelvin) of the member in the most severe zone, else of the first member with one. */
  temperature: number | null;
  /** Most severe zone state of each reading across the members. */
  states: BmsReadingStates;
}

/** Zone states of the readings a battery (or bank) row colours. */
export interface BmsReadingStates {
  soc: TState | null | undefined;
  volts: TState | null | undefined;
  amps: TState | null | undefined;
  temperature: TState | null | undefined;
}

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
}

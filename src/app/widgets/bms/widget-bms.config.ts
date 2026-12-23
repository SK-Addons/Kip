import type { BmsBankConnectionMode, ElectricalGroupConfig, ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { ListOption, WidgetOptions } from '../../core/widget/widget-options';

export interface BmsBankConfig {
  id: string;
  name: string;
  batteryIds: string[];
  connectionMode: BmsBankConnectionMode;
}

export const DEFAULT_CONFIG = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.batteries.*', 'Batteries') },
  color: 'contrast',
  ignoreZones: false,
  bmsLayout: 'rows' as 'rows' | 'rings',
  bms: {
    trackedDevices: [] as ElectricalTrackedDevice[],
    groups: [] as ElectricalGroupConfig[],
    banks: [] as BmsBankConfig[]
  }
} satisfies WidgetConfig;

export type BmsConfig = ConfigOf<typeof DEFAULT_CONFIG>;

const BANKS: ListOption<BmsConfig, ElectricalGroupConfig> = {
  kind: 'list', key: 'bms.groups', label: 'Battery Banks', itemLabel: 'bank',
  options: [
    { kind: 'text', key: 'name', label: 'Bank Name', required: true },
    { kind: 'devices', key: 'memberIds', label: 'Battery Members', root: 'electrical.batteries', asIds: true },
    {
      kind: 'select', key: 'connectionMode', label: 'Connection Mode',
      choices: [{ value: 'parallel', label: 'Parallel' }, { value: 'series', label: 'Series' }]
    }
  ],
  newItem: { name: 'New Bank', memberIds: [], connectionMode: 'parallel' }
};

export const OPTIONS: WidgetOptions<BmsConfig> = [
  {
    kind: 'select', key: 'bmsLayout', label: 'Layout',
    choices: [{ value: 'rows', label: 'Rows' }, { value: 'rings', label: 'Rings' }]
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'BMS', options: [
      {
        kind: 'devices', key: 'bms.trackedDevices', label: 'Battery Instances', root: 'electrical.batteries', wide: true,
        hint: 'Leave empty to display all discovered batteries.'
      },
      { kind: 'group', label: 'Battery Banks', options: [BANKS] }
    ]
  }
];

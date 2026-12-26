import type { BmsBankConnectionMode, ElectricalGroupConfig, ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { ListOption, WidgetOptions } from '../../core/widget/widget-options';

export interface BmsBankConfig {
  id: string;
  name: string;
  batteryIds: string[];
  connectionMode: BmsBankConnectionMode;
}

export const DEFAULT_CONFIG = {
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

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.batteries.*', 'Batteries')
} satisfies WidgetPaths;

const CONNECTION_MODES = [{ value: 'parallel', label: 'Parallel' }, { value: 'series', label: 'Series' }] as const;
const batteries = (count: number): string => count ? `${count} ${count === 1 ? 'battery' : 'batteries'}` : 'No battery yet';

const BANKS: ListOption<BmsConfig, ElectricalGroupConfig> = {
  kind: 'list', key: 'bms.groups', label: 'Battery Banks', itemLabel: 'bank',
  options: [
    { kind: 'text', key: 'name', label: 'Bank Name', required: true },
    {
      kind: 'devices', key: 'memberIds', label: 'Battery Members', root: 'electrical.batteries', asIds: true,
      noun: { one: 'battery', many: 'batteries' }, membersOf: 'bank'
    },
    { kind: 'select', key: 'connectionMode', label: 'Connection Mode', choices: CONNECTION_MODES }
  ],
  newItem: { name: 'New Bank', memberIds: [], connectionMode: 'parallel' },
  row: ({ name, memberIds, connectionMode }) => ({
    icon: 'battery_full', title: name,
    summary: `${batteries(memberIds?.length ?? 0)} · ${CONNECTION_MODES.find(({ value }) => value === connectionMode)?.label ?? ''}`
  }),
  emptyText: 'Add the first one to show its batteries together.'
};

export const OPTIONS: WidgetOptions<BmsConfig> = [
  {
    kind: 'group', section: 'layout', options: [
      {
        kind: 'select', key: 'bmsLayout', label: 'Layout',
        choices: [{ value: 'rows', label: 'Rows' }, { value: 'rings', label: 'Rings' }]
      }
    ]
  },
  {
    kind: 'tab', label: 'BMS', options: [
      {
        kind: 'devices', key: 'bms.trackedDevices', label: 'Battery Instances', root: 'electrical.batteries',
        noun: { one: 'battery', many: 'batteries' }
      },
      { kind: 'group', label: 'Battery Banks', flat: true, options: [BANKS] }
    ]
  }
];

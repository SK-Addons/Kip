import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** Tank widget layouts: vertical tank columns or horizontal rows. */
export type TankLayout = 'columns' | 'rows';

export const DEFAULT_CONFIG = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.tanks.*', 'Tanks') },
  ignoreZones: false,
  tankLayout: 'columns' as TankLayout,
  tank: {
    trackedDevices: [] as ElectricalTrackedDevice[]
  }
} satisfies WidgetConfig;

export type TanksConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<TanksConfig> = [
  {
    kind: 'select', key: 'tankLayout', label: 'Layout',
    choices: [{ value: 'columns', label: 'Columns' }, { value: 'rows', label: 'Rows' }]
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  {
    kind: 'tab', label: 'Tanks', options: [
      {
        kind: 'devices', key: 'tank.trackedDevices', label: 'Tank Instances', root: 'tanks', idParts: 2, wide: true,
        hint: 'Leave empty to display all discovered tanks.'
      }
    ]
  }
];

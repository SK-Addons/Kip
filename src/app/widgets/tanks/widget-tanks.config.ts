import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** Tank widget layouts: vertical tank columns or horizontal rows. */
export type TankLayout = 'columns' | 'rows';

export const DEFAULT_CONFIG = {
  ignoreZones: false,
  tankLayout: 'columns' as TankLayout,
  tank: {
    trackedDevices: [] as ElectricalTrackedDevice[]
  }
} satisfies WidgetConfig;

export type TanksConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.tanks.*', 'Tanks')
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<TanksConfig> = [
  {
    kind: 'group', section: 'layout', options: [
      {
        kind: 'select', key: 'tankLayout', label: 'Layout',
        choices: [{ value: 'columns', label: 'Columns' }, { value: 'rows', label: 'Rows' }]
      }
    ]
  },
  {
    kind: 'tab', label: 'Tanks', options: [
      {
        kind: 'devices', key: 'tank.trackedDevices', label: 'Tank Instances', root: 'tanks', idParts: 2,
        noun: { one: 'tank', many: 'tanks' }
      }
    ]
  }
];

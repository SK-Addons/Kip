import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  color: 'contrast',
  ignoreZones: false,
  chargerLayout: 'rows' as 'rows' | 'cards',
  charger: {
    trackedDevices: [] as ElectricalTrackedDevice[],
    optionsById: {} as Record<string, never>
  }
} satisfies WidgetConfig;

export type ChargerConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.chargers.*', 'Chargers')
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<ChargerConfig> = [
  {
    kind: 'group', section: 'layout', options: [
      {
        kind: 'select', key: 'chargerLayout', label: 'Layout',
        choices: [{ value: 'rows', label: 'Rows' }, { value: 'cards', label: 'Cards' }]
      }
    ]
  },
  {
    kind: 'tab', label: 'Chargers', options: [
      {
        kind: 'devices', key: 'charger.trackedDevices', label: 'Charger Instances', root: 'electrical.chargers',
        noun: { one: 'charger', many: 'chargers' }
      }
    ]
  }
];

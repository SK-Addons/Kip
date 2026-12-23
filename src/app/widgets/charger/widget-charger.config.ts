import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.chargers.*', 'Chargers') },
  color: 'contrast',
  ignoreZones: false,
  chargerLayout: 'rows' as 'rows' | 'cards',
  charger: {
    trackedDevices: [] as ElectricalTrackedDevice[],
    optionsById: {} as Record<string, never>
  }
} satisfies WidgetConfig;

export type ChargerConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<ChargerConfig> = [
  {
    kind: 'select', key: 'chargerLayout', label: 'Layout',
    choices: [{ value: 'rows', label: 'Rows' }, { value: 'cards', label: 'Cards' }]
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'Chargers', options: [
      {
        kind: 'devices', key: 'charger.trackedDevices', label: 'Charger Instances', root: 'electrical.chargers', wide: true,
        hint: 'Leave empty to display all discovered chargers.'
      }
    ]
  }
];

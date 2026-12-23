import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.chargers.*', 'Chargers') },
  color: 'contrast',
  ignoreZones: false,
  chargerLayout: 'rows',
  charger: {
    trackedDevices: [],
    optionsById: {}
  }
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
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

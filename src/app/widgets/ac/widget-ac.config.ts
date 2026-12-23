import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.ac.*', 'AC sources') },
  color: 'blue',
  ignoreZones: false,
  acLayout: 'rows',
  ac: {
    trackedDevices: [],
    optionsById: {}
  }
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  {
    kind: 'select', key: 'acLayout', label: 'Layout',
    choices: [{ value: 'rows', label: 'Rows' }, { value: 'cards', label: 'Cards' }, { value: 'compact', label: 'Compact strip' }]
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'AC', options: [
      {
        kind: 'devices', key: 'ac.trackedDevices', label: 'AC Instances', root: 'electrical.ac', wide: true,
        hint: 'Leave empty to display all discovered AC sources.'
      }
    ]
  }
];

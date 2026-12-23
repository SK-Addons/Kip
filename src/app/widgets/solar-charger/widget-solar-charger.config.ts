import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.solar.*', 'Solar chargers') },
  color: 'contrast',
  ignoreZones: false,
  solarLayout: 'flow',
  solarCharger: {
    trackedDevices: [],
    optionsById: {},
  }
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  {
    kind: 'select', key: 'solarLayout', label: 'Layout',
    choices: [{ value: 'flow', label: 'Flow' }, { value: 'arc', label: 'Arc' }]
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'Solar Chargers', options: [
      {
        kind: 'devices', key: 'solarCharger.trackedDevices', label: 'Charger Instances', root: 'electrical.solar', wide: true,
        hint: 'Leave empty to display all discovered chargers.'
      },
      {
        kind: 'group', label: 'Solar Array Rated Power', options: [
          { kind: 'hint', text: 'Set each charger\'s panel/array rated capacity in watts (W).' },
          { kind: 'own', key: 'solarCharger.optionsById', wide: true, load: () => import('./array-ratings-option/array-ratings-option.component').then(m => m.ARRAY_RATINGS) }
        ]
      }
    ]
  }
];

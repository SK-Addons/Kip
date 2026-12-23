import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.tanks.*', 'Tanks') },
  ignoreZones: false,
  tankLayout: 'columns',
  tank: {
    trackedDevices: []
  }
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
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

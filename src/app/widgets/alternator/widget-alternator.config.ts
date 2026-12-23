import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.alternators.*', 'Alternators') },
  color: 'contrast',
  ignoreZones: false,
  alternator: {
    trackedDevices: [],
    optionsById: {}
  }
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'Alternators', options: [
      {
        kind: 'devices', key: 'alternator.trackedDevices', label: 'Alternator Instances', root: 'electrical.alternators', wide: true,
        hint: 'Leave empty to display all discovered alternators.'
      }
    ]
  }
];

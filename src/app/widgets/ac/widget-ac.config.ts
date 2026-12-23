import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';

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

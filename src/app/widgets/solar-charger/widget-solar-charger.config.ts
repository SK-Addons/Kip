import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';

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

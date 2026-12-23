import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.propulsion.*', 'Engines') },
  color: 'contrast',
  ignoreZones: false,
  engineLayout: 'classic',
  engineMaxRpm: 4000,
  engineShowBar: true,
  engineShowNeedle: true,
  engineNeedleStyle: 'floating',
  engine: {
    trackedDevices: []
  }
};

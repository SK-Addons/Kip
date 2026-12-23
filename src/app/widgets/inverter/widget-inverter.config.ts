import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  color: 'blue',
  ignoreZones: false,
  inverterLayout: 'flow',
  inverterRatedPowerW: null,
  inverterShowAcPv: false,
  inverterPvRatedPowerW: null,
  // The Paths tab's picker lists only this boat's paths.
  filterSelfPaths: true,
  paths: {
    [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.inverters.*', 'Inverters'),
    // Inverter/chargers (Victron Multis) publish their battery side under the charger with the same id.
    chargers: deviceDiscoveryPath('self.electrical.chargers.*', 'Inverter/charger battery side'),
    // AC-coupled PV inverters (Victron publishes them as electrical.pvinverter.<id>).
    pvInverter: deviceDiscoveryPath('self.electrical.pvinverter.*', 'AC PV inverters'),
    pvInverters: deviceDiscoveryPath('self.electrical.pvinverters.*', 'AC PV inverters (plural root)'),
    // Optional. Empty: find AC-coupled PV automatically (electrical.pvinverter(s).*). Set: use this path.
    acPvPower: {
      description: 'AC PV Power (optional; empty finds the PV inverter automatically)',
      path: '',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      convertUnitTo: 'W',
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: 'W',
      showConvertUnitTo: false,
      sampleTime: 1000
    }
  },
  inverter: {
    trackedDevices: [],
    optionsById: {}
  }
};

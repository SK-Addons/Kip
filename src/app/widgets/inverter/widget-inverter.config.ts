import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** Inverter widget layouts: battery -> power -> AC out flow, or compact rows. */
export type InverterLayout = 'flow' | 'rows';

export const DEFAULT_CONFIG = {
  color: 'blue',
  ignoreZones: false,
  inverterLayout: 'flow' as InverterLayout,
  inverterRatedPowerW: null as number | null,
  inverterShowAcPv: false,
  inverterPvRatedPowerW: null as number | null,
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
    trackedDevices: [] as ElectricalTrackedDevice[],
    optionsById: {} as Record<string, never>
  }
} satisfies WidgetConfig;

export type InverterConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<InverterConfig> = [
  {
    kind: 'select', key: 'inverterLayout', label: 'Layout',
    choices: [{ value: 'flow', label: 'Flow' }, { value: 'rows', label: 'Rows' }]
  },
  {
    kind: 'number', key: 'inverterRatedPowerW', label: 'Inverter rating (W)', placeholder: 'e.g. 3000', min: 0,
    hint: 'Optional. The output bar fills against this; empty uses the display range in Signal K on the output power (or current), else the highest output seen.'
  },
  { kind: 'toggle', key: 'inverterShowAcPv', label: 'Show AC PV (AC-coupled solar on the inverter\'s output)' },
  {
    kind: 'number', key: 'inverterPvRatedPowerW', label: 'AC PV rating (W)', placeholder: 'e.g. 600', min: 0,
    hint: 'Optional. For AC-coupled PV: the AC PV bar fills against this; empty uses the display range in Signal K on the PV power, else the highest output seen.',
    shownWhen: config => config.inverterShowAcPv === true
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'Inverters', options: [
      {
        kind: 'devices', key: 'inverter.trackedDevices', label: 'Inverter Instances', root: 'electrical.inverters', wide: true,
        hint: 'Leave empty to display all discovered inverters.'
      }
    ]
  }
];

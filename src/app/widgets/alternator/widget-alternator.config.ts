import type { ElectricalCardModeConfig, ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

interface AlternatorSelection {
  trackedDevices: ElectricalTrackedDevice[];
  cardMode?: ElectricalCardModeConfig;
}

export const DEFAULT_CONFIG = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.alternators.*', 'Alternators') },
  color: 'contrast',
  ignoreZones: false,
  alternator: { trackedDevices: [] } as AlternatorSelection
} satisfies WidgetConfig;

export type AlternatorConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<AlternatorConfig> = [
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

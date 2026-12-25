import type { ElectricalCardModeConfig, ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

interface AlternatorSelection {
  trackedDevices: ElectricalTrackedDevice[];
  cardMode?: ElectricalCardModeConfig;
}

export const DEFAULT_CONFIG = {
  color: 'contrast',
  ignoreZones: false,
  alternator: { trackedDevices: [] } as AlternatorSelection
} satisfies WidgetConfig;

export type AlternatorConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.alternators.*', 'Alternators')
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<AlternatorConfig> = [
  {
    kind: 'tab', label: 'Alternators', options: [
      {
        kind: 'devices', key: 'alternator.trackedDevices', label: 'Alternator Instances', root: 'electrical.alternators',
        hint: 'Leave empty to display all discovered alternators.'
      }
    ]
  }
];

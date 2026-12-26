import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** AC widget layouts: a row per source, cards side by side, or a compact strip. */
export type AcLayout = 'rows' | 'cards' | 'compact';

export const DEFAULT_CONFIG = {
  color: 'blue',
  ignoreZones: false,
  acLayout: 'rows' as AcLayout,
  ac: {
    trackedDevices: [] as ElectricalTrackedDevice[],
    optionsById: {} as Record<string, never>
  }
} satisfies WidgetConfig;

export type AcConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.ac.*', 'AC sources')
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<AcConfig> = [
  {
    kind: 'group', section: 'layout', options: [
      {
        kind: 'select', key: 'acLayout', label: 'Layout',
        choices: [{ value: 'rows', label: 'Rows' }, { value: 'cards', label: 'Cards' }, { value: 'compact', label: 'Compact strip' }]
      }
    ]
  },
  {
    kind: 'tab', label: 'AC', options: [
      {
        kind: 'devices', key: 'ac.trackedDevices', label: 'AC Instances', root: 'electrical.ac',
        noun: { one: 'AC source', many: 'AC sources' }
      }
    ]
  }
];

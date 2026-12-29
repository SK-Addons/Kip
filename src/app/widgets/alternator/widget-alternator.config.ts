import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** Alternator widget layouts: a row per alternator, or a dial for each. */
export type AlternatorLayout = 'simple' | 'dial';

export const DEFAULT_CONFIG = {
  color: 'contrast',
  ignoreZones: false,
  alternatorLayout: 'simple' as AlternatorLayout,
  alternatorRatedCurrentA: null as number | null,
  alternator: { trackedDevices: [] as ElectricalTrackedDevice[] }
} satisfies WidgetConfig;

export type AlternatorConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.electrical.alternators.*', 'Alternators')
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<AlternatorConfig> = [
  {
    kind: 'group', section: 'layout', options: [
      {
        kind: 'select', key: 'alternatorLayout', label: 'Layout',
        choices: [{ value: 'simple', label: 'Simple' }, { value: 'dial', label: 'Dial' }]
      },
      {
        kind: 'number', key: 'alternatorRatedCurrentA', label: 'Alternator Rating', min: 0,
        hint: 'Amps. Empty: Signal K\'s range or the highest seen.'
      }
    ]
  },
  {
    kind: 'tab', label: 'Alternators', options: [
      {
        kind: 'devices', key: 'alternator.trackedDevices', label: 'Alternator Instances', root: 'electrical.alternators',
        noun: { one: 'alternator', many: 'alternators' }
      }
    ]
  }
];

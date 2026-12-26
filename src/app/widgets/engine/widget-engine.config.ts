import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** The rev dial with readings, columns, a compact strip, or the classic cluster of dials. */
export type EngineLayout = 'dial' | 'columns' | 'compact' | 'classic';

export const DEFAULT_CONFIG = {
  color: 'contrast',
  ignoreZones: false,
  engineLayout: 'classic' as EngineLayout,
  engineMaxRpm: 4000 as number | null,
  engineShowBar: true,
  engineShowNeedle: true,
  engineNeedleStyle: 'floating' as 'floating' | 'cursor' | 'pointer',
  engine: {
    trackedDevices: [] as ElectricalTrackedDevice[]
  }
} satisfies WidgetConfig;

export type EngineConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.propulsion.*', 'Engines')
} satisfies WidgetPaths;

const isClassic = (config: EngineConfig): boolean => config.engineLayout === 'classic';

export const OPTIONS: WidgetOptions<EngineConfig> = [
  {
    kind: 'group', section: 'layout', options: [
      {
        kind: 'select', key: 'engineLayout', label: 'Layout',
        choices: [{ value: 'classic', label: 'Classic dials' }, { value: 'dial', label: 'Rev dial and readings' }, { value: 'columns', label: 'Columns' }, { value: 'compact', label: 'Compact strip' }]
      },
      {
        kind: 'number', key: 'engineMaxRpm', label: 'Tachometer Maximum', min: 1000,
        hint: 'Rpm. Empty: 4000; Signal K\'s range wins.'
      }
    ]
  },
  {
    kind: 'group', label: 'Classic Dials', shownWhen: isClassic, options: [
      // The classic dials: applied to the tachometer and every small dial together.
      { kind: 'toggle', key: 'engineShowBar', label: 'Show Progress Bar' },
      { kind: 'toggle', key: 'engineShowNeedle', label: 'Show Needle Indicator' },
      {
        kind: 'select', key: 'engineNeedleStyle', label: 'Needle Style', shownWhen: config => config.engineShowNeedle === true,
        choices: [{ value: 'floating', label: 'Needle' }, { value: 'cursor', label: 'Cursor' }, { value: 'pointer', label: 'Pointer' }]
      }
    ]
  },
  {
    kind: 'tab', label: 'Engines', options: [
      {
        kind: 'devices', key: 'engine.trackedDevices', label: 'Engine Instances', root: 'propulsion',
        noun: { one: 'engine', many: 'engines' }
      }
    ]
  }
];

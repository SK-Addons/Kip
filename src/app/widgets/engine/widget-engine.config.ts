import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { ElectricalTrackedDevice } from '../../core/interfaces/widgets-interface';
import { DEVICE_PATHS_KEY, deviceDiscoveryPath } from '../../widget-kit/devices/device-discovery';
import type { WidgetOptions } from '../../core/widget/widget-options';

/** The rev dial with readings, columns, a compact strip, or the classic cluster of dials. */
export type EngineLayout = 'dial' | 'columns' | 'compact' | 'classic';

export const DEFAULT_CONFIG = {
  paths: { [DEVICE_PATHS_KEY]: deviceDiscoveryPath('self.propulsion.*', 'Engines') },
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

export type EngineConfig = ConfigOf<typeof DEFAULT_CONFIG>;

const isClassic = (config: EngineConfig): boolean => config.engineLayout === 'classic';

export const OPTIONS: WidgetOptions<EngineConfig> = [
  {
    kind: 'select', key: 'engineLayout', label: 'Layout',
    choices: [{ value: 'classic', label: 'Classic dials' }, { value: 'dial', label: 'Rev dial and readings' }, { value: 'columns', label: 'Columns' }, { value: 'compact', label: 'Compact strip' }]
  },
  // The classic dials: applied to the tachometer and every small dial together.
  { kind: 'toggle', key: 'engineShowBar', label: 'Show Progress Bar', shownWhen: isClassic },
  { kind: 'toggle', key: 'engineShowNeedle', label: 'Show Needle Indicator', shownWhen: isClassic },
  {
    kind: 'select', key: 'engineNeedleStyle', label: 'Needle Style', shownWhen: config => isClassic(config) && config.engineShowNeedle === true,
    choices: [{ value: 'floating', label: 'Needle' }, { value: 'cursor', label: 'Cursor' }, { value: 'pointer', label: 'Pointer' }]
  },
  {
    kind: 'number', key: 'engineMaxRpm', label: 'Tachometer maximum (rpm)', min: 1000,
    hint: 'At least 1000 rpm; empty uses 4000. A display range set in Signal K on the revolutions takes precedence.'
  },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'tab', label: 'Engines', options: [
      {
        kind: 'devices', key: 'engine.trackedDevices', label: 'Engine Instances', root: 'propulsion', wide: true,
        hint: 'Leave empty to display all discovered engines.'
      }
    ]
  }
];

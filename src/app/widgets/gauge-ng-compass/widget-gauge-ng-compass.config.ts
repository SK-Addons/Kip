import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: { path: null, source: null, sampleTime: 500 }
  },
  gauge: {
    type: 'ngRadial',
    subType: 'baseplateCompass', // marineCompass, baseplateCompass
    enableTicks: true,
    compassUseNumbers: false,
    showValueBox: false
  },
  color: "contrast",
  ignoreZones: false
} satisfies WidgetConfig;

export type GaugeNgCompassConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  gaugePath: {
    description: 'Numeric Data',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathSkUnitsFilter: 'rad',
    suppressBootstrapNull: true
  }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<GaugeNgCompassConfig> = [
  {
    kind: 'group', label: 'Dial', options: [
      {
        kind: 'select', key: 'gauge.subType', label: 'Rotation Element', wide: true,
        choices: [
          { value: 'marineCompass', label: 'Dial (Marine Compass)' },
          { value: 'baseplateCompass', label: 'Needle (Base plate compass)' }
        ]
      },
      { kind: 'toggle', key: 'gauge.showValueBox', label: 'Show value box' },
      { kind: 'toggle', key: 'gauge.compassUseNumbers', label: 'Show cardinal degrees' }
    ]
  }
];

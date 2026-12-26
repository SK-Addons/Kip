import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: { path: null, source: null, sampleTime: 500, convertUnitTo: 'unitless' }
  },
  displayScale: { lower: 0, upper: 100, type: 'linear' },
  gauge: {
    type: 'ngLinear',
    subType: 'vertical', // vertical | horizontal
    highlightsWidth: 5,
    enableTicks: true,
    enableNeedle: false
  },
  numInt: 1,
  numDecimal: 0,
  color: 'contrast',
  ignoreZones: false
} satisfies WidgetConfig;

export type GaugeNgLinearConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  gaugePath: { description: 'Numeric Data', pathType: 'number', showPathSkUnitsFilter: true, suppressBootstrapNull: true }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<GaugeNgLinearConfig> = [
  {
    kind: 'group', label: 'Scale', options: [
      { kind: 'number', key: 'displayScale.lower', label: 'Scale Start' },
      { kind: 'number', key: 'displayScale.upper', label: 'Scale End' },
      { kind: 'number', key: 'gauge.highlightsWidth', label: 'Highlights Width', min: 0, max: 25, required: true },
      { kind: 'toggle', key: 'gauge.enableNeedle', label: 'Show Needle Indicator' },
      { kind: 'toggle', key: 'gauge.enableTicks', label: 'Show Ticks' },
      {
        kind: 'select', key: 'gauge.subType', label: 'Orientation', wide: true,
        choices: [{ value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal' }]
      }
    ]
  },
  {
    kind: 'group', label: 'Readout', options: [
      { kind: 'number', key: 'numInt', label: 'Integer Places', min: 1, max: 5, required: true },
      DECIMAL_PLACES
    ]
  }
];

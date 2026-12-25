import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: {
      description: 'Numeric Data',
      path: null,
      source: null,
      pathType: 'number',
      suppressBootstrapNull: true,
      isPathConfigurable: true,
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      convertUnitTo: 'unitless',
      sampleTime: 500
    }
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

export const OPTIONS: WidgetOptions<GaugeNgLinearConfig> = [
  { kind: 'number', key: 'displayScale.lower', label: 'Scale Start', placeholder: 'Enter number...' },
  { kind: 'number', key: 'displayScale.upper', label: 'Scale End', placeholder: 'Enter number...' },
  { kind: 'number', key: 'numInt', label: 'Integer Places', min: 1, max: 5, required: true },
  { ...DECIMAL_PLACES },
  { kind: 'number', key: 'gauge.highlightsWidth', label: 'Highlights Width', min: 0, max: 25, required: true },
  { kind: 'toggle', key: 'gauge.enableNeedle', label: 'Show Needle Indicator' },
  { kind: 'toggle', key: 'gauge.enableTicks', label: 'Show Ticks' },
  {
    kind: 'select', key: 'gauge.subType', label: 'Orientation', wide: true,
    choices: [{ value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal' }]
  }
];

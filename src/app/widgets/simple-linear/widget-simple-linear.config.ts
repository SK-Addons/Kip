import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    'gaugePath': {
      description: 'Numeric Data',
      path: null,
      source: null,
      pathType: 'number',
      isPathConfigurable: true,
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: 'V',
      convertUnitTo: 'V',
      sampleTime: 500
    }
  },
  displayScale: { lower: 0, upper: 15, type: 'linear' },
  gauge: { type: 'simpleLinear', unitLabelFormat: 'full' },
  numInt: 1,
  numDecimal: 2,
  ignoreZones: false,
  color: 'contrast'
} satisfies WidgetConfig;

export type SimpleLinearConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<SimpleLinearConfig> = [
  { kind: 'number', key: 'displayScale.lower', label: 'Scale Start', placeholder: 'Enter number...' },
  { kind: 'number', key: 'displayScale.upper', label: 'Scale End', placeholder: 'Enter number...' },
  { kind: 'number', key: 'numInt', label: 'Integer Places', min: 1, max: 5, required: true },
  { ...DECIMAL_PLACES },
  {
    kind: 'select', key: 'gauge.unitLabelFormat', label: 'Unit Label', wide: true,
    choices: [{ value: 'full', label: 'Full Label' }, { value: 'abr', label: 'First Letter Only' }]
  }
];

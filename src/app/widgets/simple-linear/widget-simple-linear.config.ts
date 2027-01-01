import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  title: 'Simple Linear',
  filterSelfPaths: true,
  paths: {
    gaugePath: { path: null, source: null, sampleTime: 500, convertUnitTo: 'V' }
  },
  displayScale: { lower: 0, upper: 15, type: 'linear' },
  gauge: { type: 'simpleLinear', unitLabelFormat: 'full' },
  numInt: 1,
  numDecimal: 2,
  ignoreZones: false,
  color: 'contrast'
} satisfies WidgetConfig;

export type SimpleLinearConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  gaugePath: { description: 'Numeric Data', pathType: 'number', numericUnitsOnly: true, pathSkUnitsFilter: 'V', showPathSkUnitsFilter: true }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<SimpleLinearConfig> = [
  {
    kind: 'group', section: 'scale', options: [
      { kind: 'number', key: 'displayScale.lower', label: 'Scale Start' },
      { kind: 'number', key: 'displayScale.upper', label: 'Scale End' },
      {
        kind: 'select', key: 'gauge.unitLabelFormat', label: 'Unit Label', wide: true,
        choices: [{ value: 'full', label: 'Full Label' }, { value: 'abr', label: 'First Letter Only' }]
      }
    ]
  },
  {
    kind: 'group', section: 'readout', options: [
      { kind: 'number', key: 'numInt', label: 'Integer Places', min: 1, max: 5, required: true },
      DECIMAL_PLACES
    ]
  }
];

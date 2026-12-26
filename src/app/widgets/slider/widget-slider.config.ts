import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  displayName: 'Slider Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: { path: null, source: null, sampleTime: 500 }
  },
  displayScale: {
    lower: 0,
    upper: 1,
    type: 'linear'
  },
  sliderValueDisplay: 'percent' as 'percent' | 'value' | 'none',
  numDecimal: 2,
  color: 'contrast'
} satisfies WidgetConfig;

export type SliderConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  // The slider sends the value as Signal K has it: no conversion.
  gaugePath: { description: 'PUT Supported Numeric Path', pathType: 'number', convertUnitTo: 'unitless', supportsPut: true }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<SliderConfig> = [
  {
    kind: 'group', label: 'Scale', options: [
      { kind: 'number', key: 'displayScale.lower', label: 'Scale Start' },
      { kind: 'number', key: 'displayScale.upper', label: 'Scale End' }
    ]
  },
  {
    kind: 'group', label: 'Readout', options: [
      {
        kind: 'select', key: 'sliderValueDisplay', label: 'Value Display',
        choices: [{ value: 'percent', label: 'Percentage' }, { value: 'value', label: 'Value' }, { value: 'none', label: 'None' }]
      },
      { ...DECIMAL_PLACES, enabledWhen: config => config.sliderValueDisplay === 'value' }
    ]
  }
];

import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: false,
  displayName: 'Slider Label',
  filterSelfPaths: true,
  paths: {
    'gaugePath': {
      description: 'PUT Supported Numeric Path. IMPORTANT: Format must be set to (base)',
      path: null,
      source: null,
      pathType: 'number',
      isPathConfigurable: true,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: null,
      showConvertUnitTo: false,
      convertUnitTo: undefined,
      supportsPut: true,
      sampleTime: 500
    }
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

export const OPTIONS: WidgetOptions<SliderConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'number', key: 'displayScale.lower', label: 'Scale Start', placeholder: 'Enter number...' },
  { kind: 'number', key: 'displayScale.upper', label: 'Scale End', placeholder: 'Enter number...' },
  {
    kind: 'select', key: 'sliderValueDisplay', label: 'Value Display',
    choices: [{ value: 'percent', label: 'Percentage' }, { value: 'value', label: 'Value' }, { value: 'none', label: 'None' }]
  },
  { kind: 'number', key: 'numDecimal', label: 'Decimal Places', min: 0, max: 5, required: true, enabledWhen: config => config.sliderValueDisplay === 'value' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

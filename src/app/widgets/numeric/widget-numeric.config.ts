import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    numericPath: { path: null, source: null, sampleTime: 500, convertUnitTo: 'unitless' }
  },
  showMax: false,
  showMin: false,
  numDecimal: 1,
  showMiniChart: false,
  yScaleMin: 0,
  yScaleMax: 10,
  inverseYAxis: false,
  verticalChart: false,
  color: 'contrast',
  ignoreZones: false
} satisfies WidgetConfig;

export type NumericConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  numericPath: { description: 'Numeric Data', pathType: 'number', showPathSkUnitsFilter: true, suppressBootstrapNull: true }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<NumericConfig> = [
  {
    kind: 'group', label: 'Readout', options: [
      { ...DECIMAL_PLACES, wide: true },
      { kind: 'toggle', key: 'showMin', label: 'Show Min recorded value' },
      { kind: 'toggle', key: 'showMax', label: 'Show Max recorded value' }
    ]
  },
  {
    kind: 'group', key: 'showMiniChart', label: 'Background Graph', hint: 'Too many graphs may affect performance.', options: [
      { kind: 'number', key: 'yScaleMin', label: 'Suggested Scale Start', required: true },
      { kind: 'number', key: 'yScaleMax', label: 'Suggested Scale End', required: true },
      { kind: 'toggle', key: 'inverseYAxis', label: 'Inverse Scale Axis' },
      { kind: 'toggle', key: 'verticalChart', label: 'Vertical Data Graph' }
    ]
  }
];

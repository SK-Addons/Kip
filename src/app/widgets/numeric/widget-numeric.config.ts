import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    "numericPath": {
      description: "Numeric Data",
      path: null,
      source: null,
      pathType: "number",
      suppressBootstrapNull: true,
      isPathConfigurable: true,
      convertUnitTo: "unitless",
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      sampleTime: 500
    }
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

export const OPTIONS: WidgetOptions<NumericConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'number', key: 'numDecimal', label: 'Decimal Places', min: 0, max: 5, required: true, wide: true },
  { kind: 'toggle', key: 'showMin', label: 'Show Min recorded value' },
  { kind: 'toggle', key: 'showMax', label: 'Show Max recorded value' },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  { kind: 'toggle', key: 'showMiniChart', label: 'Show Background Graph', remark: '(Too many graphs may affect performance)', wide: true },
  { kind: 'number', key: 'yScaleMin', label: 'Suggested Scale Start', required: true },
  { kind: 'number', key: 'yScaleMax', label: 'Suggested Scale End', required: true },
  { kind: 'toggle', key: 'inverseYAxis', label: 'Inverse Scale Axis' },
  { kind: 'toggle', key: 'verticalChart', label: 'Vertical Data Graph' }
];

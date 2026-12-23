import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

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
    type: 'ngRadial',
    subType: 'measuring',
    highlightsWidth: 5,
    scaleStart: 180,
    barStartPosition: 'left' as 'left' | 'middle' | 'right',
    enableTicks: true,
    enableProgressbar: true,
    enableNeedle: true,
    needleStyle: 'floating' as 'floating' | 'cursor' | 'pointer'
  },
  numInt: 1,
  numDecimal: 0,
  color: 'contrast',
  ignoreZones: false
} satisfies WidgetConfig;

export type GaugeNgRadialConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<GaugeNgRadialConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'number', key: 'displayScale.lower', label: 'Scale Start', placeholder: 'Enter number...' },
  { kind: 'number', key: 'displayScale.upper', label: 'Scale End', placeholder: 'Enter number...' },
  { kind: 'number', key: 'numInt', label: 'Integer Places', min: 1, max: 5, required: true },
  { kind: 'number', key: 'numDecimal', label: 'Decimal Places', min: 0, max: 5, required: true },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'number', key: 'gauge.highlightsWidth', label: 'Highlights Width', min: 0, max: 25, required: true },
  { kind: 'toggle', key: 'gauge.enableNeedle', label: 'Show Needle Indicator' },
  {
    kind: 'select', key: 'gauge.needleStyle', label: 'Needle Style', enabledWhen: config => config.gauge?.enableNeedle === true,
    choices: [{ value: 'floating', label: 'Needle' }, { value: 'cursor', label: 'Cursor' }, { value: 'pointer', label: 'Pointer' }]
  },
  { kind: 'toggle', key: 'gauge.enableProgressbar', label: 'Show Progress Bar' },
  { kind: 'toggle', key: 'gauge.enableTicks', label: 'Show Ticks', wide: true },
  {
    kind: 'select', key: 'gauge.subType', label: 'Gauge Type',
    choices: [{ value: 'measuring', label: 'Measuring' }, { value: 'capacity', label: 'Capacity' }]
  },
  {
    kind: 'select', key: 'gauge.barStartPosition', label: 'Progress Bar Start Position', shownWhen: config => config.gauge?.subType === 'measuring',
    choices: [{ value: 'left', label: 'Left' }, { value: 'middle', label: 'Middle' }, { value: 'right', label: 'Right' }]
  },
  {
    kind: 'number', key: 'gauge.scaleStart', label: 'Progress Bar Start Angle', min: 1, max: 360, required: true,
    shownWhen: config => config.gauge?.subType === 'capacity'
  },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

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

export const PATHS = {
  gaugePath: { description: 'Numeric Data', pathType: 'number', showPathSkUnitsFilter: true, suppressBootstrapNull: true }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<GaugeNgRadialConfig> = [
  {
    kind: 'group', label: 'Scale', options: [
      { kind: 'number', key: 'displayScale.lower', label: 'Scale Start' },
      { kind: 'number', key: 'displayScale.upper', label: 'Scale End' },
      { kind: 'toggle', key: 'gauge.enableTicks', label: 'Show Ticks' },
      { kind: 'number', key: 'gauge.highlightsWidth', label: 'Highlights Width', min: 0, max: 25, required: true }
    ]
  },
  {
    kind: 'group', label: 'Readout', options: [
      { kind: 'number', key: 'numInt', label: 'Integer Places', min: 1, max: 5, required: true },
      DECIMAL_PLACES
    ]
  },
  {
    kind: 'group', label: 'Gauge', options: [
      {
        kind: 'select', key: 'gauge.subType', label: 'Gauge Type',
        choices: [{ value: 'measuring', label: 'Measuring' }, { value: 'capacity', label: 'Capacity' }]
      },
      { kind: 'toggle', key: 'gauge.enableProgressbar', label: 'Show Progress Bar' },
      {
        kind: 'select', key: 'gauge.barStartPosition', label: 'Progress Bar Start Position', shownWhen: config => config.gauge?.subType === 'measuring',
        choices: [{ value: 'left', label: 'Left' }, { value: 'middle', label: 'Middle' }, { value: 'right', label: 'Right' }]
      },
      {
        kind: 'number', key: 'gauge.scaleStart', label: 'Progress Bar Start Angle', min: 1, max: 360, required: true,
        shownWhen: config => config.gauge?.subType === 'capacity'
      },
      { kind: 'toggle', key: 'gauge.enableNeedle', label: 'Show Needle Indicator' },
      {
        kind: 'select', key: 'gauge.needleStyle', label: 'Needle Style', enabledWhen: config => config.gauge?.enableNeedle === true,
        choices: [{ value: 'floating', label: 'Needle' }, { value: 'cursor', label: 'Cursor' }, { value: 'pointer', label: 'Pointer' }]
      }
    ]
  }
];

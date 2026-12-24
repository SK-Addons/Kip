import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Chart Label',
  color: 'contrast',
  filterSelfPaths: true,
  datachartPath: null as string | null,
  datachartSource: null as string | null,
  convertUnitTo: null as string | null,
  timeScale: 'minute', // second | minute | hour
  period: 10,
  numDecimal: 1,
  inverseYAxis: false,
  datasetAverageArray: 'sma' as 'sma' | 'avg',
  showDataPoints: false,
  showAverageData: true,
  trackAgainstAverage: false,
  showDatasetMinimumValueLine: false,
  showDatasetMaximumValueLine: false,
  showDatasetAverageValueLine: true,
  showLabel: true,
  showTimeScale: false,
  startScaleAtZero: false,
  verticalChart: false,
  showYScale: false,
  yScaleSuggestedMin: null as number | null,
  yScaleSuggestedMax: null as number | null,
  enableMinMaxScaleLimit: false,
  yScaleMin: null as number | null,
  yScaleMax: null as number | null,
} satisfies WidgetConfig;

export type DataChartConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<DataChartConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display' },
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'group', label: 'Series', options: [
      { kind: 'number', key: 'numDecimal', label: 'Value Decimal Places', min: 0, max: 5, required: true },
      { kind: 'toggle', key: 'showDataPoints', label: 'Display Data Points' },
      { kind: 'toggle', key: 'showAverageData', label: 'Display Moving Average' },
      { kind: 'toggle', key: 'trackAgainstAverage', label: 'Track Against Moving Average', enabledWhen: config => config.showAverageData === true },
      { kind: 'toggle', key: 'verticalChart', label: 'Vertical Data Graph' }
    ]
  },
  {
    kind: 'group', label: 'Data Scale', options: [
      { kind: 'number', key: 'yScaleSuggestedMin', label: 'Suggested Min', enabledWhen: config => !config.enableMinMaxScaleLimit },
      { kind: 'number', key: 'yScaleSuggestedMax', label: 'Suggested Max', enabledWhen: config => !config.enableMinMaxScaleLimit },
      { kind: 'toggle', key: 'enableMinMaxScaleLimit', label: 'Fixed Scale', remark: '(The scale is automatic otherwise)', wide: true },
      { kind: 'number', key: 'yScaleMin', label: 'Min', required: true, enabledWhen: config => config.enableMinMaxScaleLimit === true },
      { kind: 'number', key: 'yScaleMax', label: 'Max', required: true, enabledWhen: config => config.enableMinMaxScaleLimit === true },
      { kind: 'toggle', key: 'showYScale', label: 'Show Scale Ticks' },
      { kind: 'toggle', key: 'inverseYAxis', label: 'Inverse Scale' }
    ]
  },
  { kind: 'group', label: 'Time Scale', options: [{ kind: 'toggle', key: 'showTimeScale', label: 'Show Scale Ticks' }] },
  {
    kind: 'group', label: 'Dataset', options: [
      { kind: 'toggle', key: 'showDatasetMaximumValueLine', label: 'Show Maximum Line' },
      { kind: 'toggle', key: 'showDatasetAverageValueLine', label: 'Show Average Line' },
      { kind: 'toggle', key: 'showDatasetMinimumValueLine', label: 'Show Minimum Line' }
    ]
  },
  {
    kind: 'tab', label: 'Dataset', options: [
      { kind: 'own', key: 'datachartPath', wide: true, load: () => import('./dataset-option/dataset-option.component').then(m => m.DATASET) },
      { kind: 'hint', text: 'Time scale and duration set how much history the chart shows (the chart window). Data is sampled to keep roughly 120 points across the window; very short windows may show fewer points for performance.' },
      {
        kind: 'select', key: 'timeScale', label: 'Time Scale',
        choices: [{ value: 'day', label: 'Days' }, { value: 'hour', label: 'Hours' }, { value: 'minute', label: 'Minutes' }, { value: 'second', label: 'Seconds' }]
      },
      { kind: 'number', key: 'period', label: 'Duration', min: 1, maxFor: config => config.timeScale === 'day' ? 365 : 60, required: true },
      { kind: 'hint', text: 'When the time scale is minutes or longer, the Data Chart can be pre-filled with historical data. See Help, History API.' }
    ]
  }
];

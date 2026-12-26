import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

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
  {
    kind: 'group', label: 'Series', options: [
      { ...DECIMAL_PLACES, label: 'Value Decimal Places' },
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
      { kind: 'toggle', key: 'enableMinMaxScaleLimit', label: 'Fixed Scale', remark: 'The scale is automatic otherwise', wide: true },
      { kind: 'number', key: 'yScaleMin', label: 'Min', required: true, enabledWhen: config => config.enableMinMaxScaleLimit === true },
      { kind: 'number', key: 'yScaleMax', label: 'Max', required: true, enabledWhen: config => config.enableMinMaxScaleLimit === true },
      { kind: 'toggle', key: 'showYScale', label: 'Show Ticks' },
      { kind: 'toggle', key: 'inverseYAxis', label: 'Inverse Scale' }
    ]
  },
  { kind: 'group', label: 'Time Scale', options: [{ kind: 'toggle', key: 'showTimeScale', label: 'Show Ticks' }] },
  {
    kind: 'group', label: 'Dataset', options: [
      { kind: 'toggle', key: 'showDatasetMaximumValueLine', label: 'Show Maximum' },
      { kind: 'toggle', key: 'showDatasetAverageValueLine', label: 'Show Average Line' },
      { kind: 'toggle', key: 'showDatasetMinimumValueLine', label: 'Show Minimum' }
    ]
  },
  {
    kind: 'tab', label: 'Dataset', options: [
      {
        kind: 'group', label: 'Charted Path', options: [
          { kind: 'own', key: 'datachartPath', load: () => import('./dataset-option/dataset-option.component').then(m => m.DATASET) }
        ]
      },
      {
        kind: 'group', label: 'Chart Window',
        hint: 'Time Scale and Duration set how much history the chart shows, sampled to about 120 points: a very short window may show fewer. From minutes up, the chart starts with the history of the path (Help, History API).',
        options: [
          {
            kind: 'select', key: 'timeScale', label: 'Time Scale',
            choices: [{ value: 'day', label: 'Days' }, { value: 'hour', label: 'Hours' }, { value: 'minute', label: 'Minutes' }, { value: 'second', label: 'Seconds' }]
          },
          { kind: 'number', key: 'period', label: 'Duration', min: 1, maxFor: config => config.timeScale === 'day' ? 365 : 60, required: true }
        ]
      }
    ]
  }
];

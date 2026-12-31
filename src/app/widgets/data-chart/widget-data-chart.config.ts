import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  title: 'Data Chart',
  color: 'contrast',
  ignoreZones: true,
  /** The pale bands behind the curve. */
  showZoneBands: true,
  /** The main series takes the colour of each zone it crosses. */
  colorSeriesByZone: true,
  filterSelfPaths: true,
  datachartPath: null as string | null,
  datachartSource: null as string | null,
  convertUnitTo: null as string | null,
  timeScale: 'minute', // second | minute | hour
  period: 10,
  numDecimal: 1,
  inverseYAxis: false,
  datasetAverageArray: 'sma' as 'sma' | 'avg',
  /** The value as points, not as a line. */
  showDataPoints: false,
  series: 'both' as 'value' | 'average' | 'both',
  /** The moving average is the main series, when both are shown. */
  trackAgainstAverage: false,
  showDatasetMinimumValueLine: false,
  showDatasetMaximumValueLine: false,
  showDatasetAverageValueLine: true,
  showTitle: true,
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
    kind: 'group', section: 'appearance', options: [
      { kind: 'toggle', key: 'showZoneBands', label: 'Show Zone Bands', enabledWhen: config => !config.ignoreZones },
      { kind: 'toggle', key: 'colorSeriesByZone', label: 'Color Main Series by Zone', enabledWhen: config => !config.ignoreZones }
    ]
  },
  { kind: 'group', section: 'readout', options: [{ ...DECIMAL_PLACES, label: 'Value Decimal Places' }] },
  { kind: 'group', section: 'layout', options: [{ kind: 'toggle', key: 'verticalChart', label: 'Vertical Data Graph' }] },
  {
    kind: 'group', label: 'Displayed Series', options: [
      {
        kind: 'select', key: 'series', label: 'Display',
        choices: [{ value: 'value', label: 'Value' }, { value: 'average', label: 'Moving Average' }, { value: 'both', label: 'Value and Moving Average' }]
      },
      {
        kind: 'select', key: 'trackAgainstAverage', label: 'Main Series',
        choices: [{ value: false, label: 'Value' }, { value: true, label: 'Moving Average' }],
        shownWhen: config => config.series === 'both'
      },
      { kind: 'toggle', key: 'showDataPoints', label: 'Show Value as Data Points', shownWhen: config => config.series !== 'average' }
    ]
  },
  {
    kind: 'group', label: 'Data Scale', options: [
      {
        kind: 'number', key: 'yScaleSuggestedMin', label: 'Suggested Min', hint: 'The scale starts here, or lower if the data does.',
        enabledWhen: config => !config.enableMinMaxScaleLimit
      },
      {
        kind: 'number', key: 'yScaleSuggestedMax', label: 'Suggested Max', hint: 'The scale ends here, or higher if the data does.',
        enabledWhen: config => !config.enableMinMaxScaleLimit
      },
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

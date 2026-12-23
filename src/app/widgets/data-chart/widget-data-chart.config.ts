import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  displayName: 'Chart Label',
  color: 'contrast',
  filterSelfPaths: true,
  datachartPath: null,
  datachartSource: null,
  convertUnitTo: null,
  timeScale: 'minute', // second | minute | hour
  period: 10,
  numDecimal: 1,
  inverseYAxis: false,
  datasetAverageArray: 'sma', // sma | avg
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
  yScaleSuggestedMin: undefined,
  yScaleSuggestedMax: undefined,
  enableMinMaxScaleLimit: false,
  yScaleMin: undefined,
  yScaleMax: undefined,
};

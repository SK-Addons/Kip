import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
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
  sliderValueDisplay: 'percent',
  numDecimal: 2,
  color: 'contrast'
};

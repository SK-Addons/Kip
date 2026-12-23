import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    'gaugePath': {
      description: 'Numeric Data',
      path: null,
      source: null,
      pathType: 'number',
      isPathConfigurable: true,
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: 'V',
      convertUnitTo: 'V',
      sampleTime: 500
    }
  },
  displayScale: { lower: 0, upper: 15, type: 'linear' },
  gauge: { type: 'simpleLinear', unitLabelFormat: 'full' },
  numInt: 1,
  numDecimal: 2,
  ignoreZones: false,
  color: 'contrast'
};

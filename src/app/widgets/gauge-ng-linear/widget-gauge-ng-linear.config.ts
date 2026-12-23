import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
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
    type: 'ngLinear',
    subType: 'vertical', // vertical | horizontal
    highlightsWidth: 5,
    enableTicks: true,
    enableNeedle: false
  },
  numInt: 1,
  numDecimal: 0,
  color: 'contrast',
  ignoreZones: false
};

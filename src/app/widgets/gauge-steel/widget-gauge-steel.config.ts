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
      isPathConfigurable: true,
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      convertUnitTo: 'unitless',
      sampleTime: 500
    }
  },
  displayScale: { type: 'linear', lower: 0, upper: 100 },
  gauge: {
    type: 'steel',
    subType: 'radial',
    backgroundColor: 'carbon',
    faceColor: 'anthracite',
    radialSize: 'full',
    digitalMeter: false
  },
  numDecimal: 2,
  ignoreZones: false
};

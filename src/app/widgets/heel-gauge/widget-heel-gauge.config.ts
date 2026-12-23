import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Heel',
  filterSelfPaths: true,
  paths: {
    angle: {
      description: 'Heel / Roll / Other Angle',
      path: 'self.navigation.attitude.roll',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      convertUnitTo: 'deg',
      sampleTime: 1000,
      pathRequired: true
    }
  },
  gauge: {
    type: 'angle',
    invertAngle: false,
    sideLabel: true
  },
  numInt: 1,
  numDecimal: 0,
  color: 'contrast'
};

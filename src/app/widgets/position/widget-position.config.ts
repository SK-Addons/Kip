import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  supportAutomaticHistoricalSeries: false,
  displayName: 'Position',
  filterSelfPaths: true,
  paths: {
    longPath: {
      description: 'Longitude',
      path: 'self.navigation.position.longitude',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      convertUnitTo: 'longitudeMin',
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      sampleTime: 500
    },
    latPath: {
      description: 'Latitude',
      path: 'self.navigation.position.latitude',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      convertUnitTo: 'latitudeMin',
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      sampleTime: 500
    }
  },
  color: 'contrast'
};

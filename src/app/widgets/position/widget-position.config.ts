import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';

export const DEFAULT_CONFIG = {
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
} satisfies WidgetConfig;

export type PositionConfig = ConfigOf<typeof DEFAULT_CONFIG>;

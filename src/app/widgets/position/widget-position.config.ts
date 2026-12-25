import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';

export const DEFAULT_CONFIG = {
  displayName: 'Position',
  filterSelfPaths: true,
  paths: {
    longPath: { path: 'self.navigation.position.longitude', source: 'default', sampleTime: 500, convertUnitTo: 'longitudeMin' },
    latPath: { path: 'self.navigation.position.latitude', source: 'default', sampleTime: 500, convertUnitTo: 'latitudeMin' }
  },
  color: 'contrast'
} satisfies WidgetConfig;

export type PositionConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  longPath: { description: 'Longitude', pathType: 'number', showPathSkUnitsFilter: true },
  latPath: { description: 'Latitude', pathType: 'number', showPathSkUnitsFilter: true }
} satisfies WidgetPaths;

import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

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

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

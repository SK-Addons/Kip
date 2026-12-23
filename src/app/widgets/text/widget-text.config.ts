import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    "stringPath": {
      description: "String Data",
      path: null,
      source: null,
      pathType: "string",
      isPathConfigurable: true,
      sampleTime: 500
    }
  },
  color: 'contrast'
};

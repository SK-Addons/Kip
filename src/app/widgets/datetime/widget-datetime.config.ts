import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  displayName: 'Time Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: {
      description: 'Date / Time',
      path: null,
      source: null,
      pathType: 'Date',
      isPathConfigurable: true,
      sampleTime: 1000
    }
  },
  dateFormat: 'dd/MM/yyyy HH:mm:ss',
  dateTimezone: 'Atlantic/Azores',
  color: 'contrast'
};

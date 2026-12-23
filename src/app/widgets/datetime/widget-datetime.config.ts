import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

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

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'text', key: 'dateFormat', label: 'Date & Time Format', placeholder: 'dd/MM/yyyy HH:mm:ss', required: true, wide: true },
  { kind: 'own', key: 'dateTimezone', wide: true, load: () => import('./time-zone-option/time-zone-option.component').then(m => m.TIME_ZONE) },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

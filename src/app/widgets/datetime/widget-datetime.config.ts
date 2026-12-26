import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  title: 'Date & Time',
  filterSelfPaths: true,
  paths: {
    gaugePath: { path: null, source: null, sampleTime: 1000 }
  },
  dateFormat: 'dd/MM/yyyy HH:mm:ss',
  dateTimezone: 'Atlantic/Azores',
  color: 'contrast'
} satisfies WidgetConfig;

export type DatetimeConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  gaugePath: { description: 'Date / Time', pathType: 'Date' }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<DatetimeConfig> = [
  {
    kind: 'group', label: 'Date & Time', options: [
      { kind: 'text', key: 'dateFormat', label: 'Date & Time Format', hint: 'For example dd/MM/yyyy HH:mm:ss', required: true, wide: true },
      { kind: 'own', key: 'dateTimezone', load: () => import('./time-zone-option/time-zone-option.component').then(m => m.TIME_ZONE) }
    ]
  }
];

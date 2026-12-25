import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';

export const DEFAULT_CONFIG = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    stringPath: { path: null, source: null, sampleTime: 500 }
  },
  color: 'contrast'
} satisfies WidgetConfig;

export type TextConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  stringPath: { description: 'String Data', pathType: 'string' }
} satisfies WidgetPaths;

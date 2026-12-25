import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';

export const DEFAULT_CONFIG = {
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
} satisfies WidgetConfig;

export type TextConfig = ConfigOf<typeof DEFAULT_CONFIG>;

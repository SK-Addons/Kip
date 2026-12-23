import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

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

export const OPTIONS: WidgetOptions<TextConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

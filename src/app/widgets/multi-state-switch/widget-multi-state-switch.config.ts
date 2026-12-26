import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';

export const DEFAULT_CONFIG = {
  displayName: 'Switch Label',
  showLabel: true,
  filterSelfPaths: true,
  paths: {
    controlPath: { path: null, source: null, sampleTime: 500 }
  },
  color: 'contrast',
} satisfies WidgetConfig;

export type MultiStateSwitchConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  controlPath: { description: 'Multi-state control path', pathType: 'multiple', supportsPut: true }
} satisfies WidgetPaths;

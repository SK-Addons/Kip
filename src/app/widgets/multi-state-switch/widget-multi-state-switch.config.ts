import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Switch Label',
  showLabel: true,
  filterSelfPaths: true,
  paths: {
    controlPath: {
      description: 'Multi-state control path',
      path: null,
      source: null,
      pathType: 'multiple',
      supportsPut: true,
      isPathConfigurable: true,
      pathRequired: true,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: null,
      showConvertUnitTo: false,
      convertUnitTo: undefined,
      sampleTime: 500
    }
  },
  color: 'contrast',
} satisfies WidgetConfig;

export type MultiStateSwitchConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<MultiStateSwitchConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display' },
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

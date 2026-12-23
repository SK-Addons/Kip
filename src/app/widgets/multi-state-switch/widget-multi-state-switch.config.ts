import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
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
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display' },
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

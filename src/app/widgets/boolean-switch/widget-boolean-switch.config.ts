import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { type ListItem, type ListOption, NEW_PATH, type PathSettings, type WidgetOptions } from '../../core/widget/widget-options';

/** A control of the panel. */
export interface SwitchControl extends ListItem {
  label: string;
  type: 'toggle' | 'push' | 'indicator';
  color: string;
  /** Its path holds 1 or 0 instead of true or false. */
  numeric: boolean;
  path: PathSettings;
}

export interface SwitchPanelConfig extends IWidgetSvcConfig {
  controls: SwitchControl[];
}

export const DEFAULT_CONFIG: SwitchPanelConfig = {
  displayName: 'Switch Panel Label',
  showLabel: true,
  filterSelfPaths: true,
  color: 'contrast',
  putEnable: true,
  controls: []
};

const CONTROLS: ListOption<SwitchPanelConfig, SwitchControl> = {
  kind: 'list', key: 'controls', label: 'Controls', itemLabel: 'control',
  options: [
    { kind: 'text', key: 'label', label: 'Label', placeholder: 'Enter a display label...', required: true },
    {
      kind: 'select', key: 'type', label: 'Type',
      choices: [{ value: 'toggle', label: 'Toggle' }, { value: 'push', label: 'Push' }, { value: 'indicator', label: 'Indicator' }]
    },
    { kind: 'color', key: 'color', label: 'Color' },
    { kind: 'toggle', key: 'numeric', label: 'Use numeric path', wide: true },
    {
      kind: 'path', key: 'path',
      // An indicator only reads. A numeric path is read as it is, 1 or 0: a unit would change it.
      spec: ({ numeric, type }) => ({ pathType: numeric ? 'number' : 'boolean', supportsPut: type !== 'indicator', showConvertUnitTo: false })
    }
  ],
  newItem: { label: '', type: 'toggle', color: 'contrast', numeric: false, path: NEW_PATH }
};

export const OPTIONS: WidgetOptions<SwitchPanelConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display' },
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  CONTROLS
];

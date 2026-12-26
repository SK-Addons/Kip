import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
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

export const DEFAULT_CONFIG = {
  displayName: 'Switch Panel Label',
  showLabel: true,
  filterSelfPaths: true,
  color: 'contrast',
  putEnable: true,
  controls: [] as SwitchControl[]
} satisfies WidgetConfig;

export type SwitchPanelConfig = ConfigOf<typeof DEFAULT_CONFIG>;

const TYPES = [{ value: 'toggle', label: 'Toggle' }, { value: 'push', label: 'Push' }, { value: 'indicator', label: 'Indicator' }] as const;
const TYPE_ICONS: Record<SwitchControl['type'], string> = { toggle: 'toggle_on', push: 'touch_app', indicator: 'lightbulb' };

const CONTROLS: ListOption<SwitchPanelConfig, SwitchControl> = {
  kind: 'list', key: 'controls', label: 'Controls', itemLabel: 'control',
  options: [
    { kind: 'text', key: 'label', label: 'Label', required: true },
    { kind: 'select', key: 'type', label: 'Type', choices: TYPES },
    { kind: 'color', key: 'color', label: 'Color' },
    { kind: 'toggle', key: 'numeric', label: 'Use numeric path', wide: true },
    {
      kind: 'path', key: 'path',
      // An indicator only reads. A numeric path is read as it is, 1 or 0: a unit would change it.
      spec: ({ numeric, type }) => ({ pathType: numeric ? 'number' : 'boolean', supportsPut: type !== 'indicator', showConvertUnitTo: false })
    }
  ],
  newItem: { label: '', type: 'toggle', color: 'contrast', numeric: false, path: NEW_PATH },
  row: ({ label, type, color, path }) => ({
    icon: TYPE_ICONS[type], title: label, color,
    summary: `${TYPES.find(({ value }) => value === type)?.label} · ${path.path || 'No path yet'}`
  })
};

export const OPTIONS: WidgetOptions<SwitchPanelConfig> = [
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  CONTROLS
];

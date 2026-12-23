import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import { type ListItem, type ListOption, NEW_PATH, type PathSettings, type WidgetOptions } from '../../core/widget/widget-options';

/** A row of the panel. */
export interface ZoneControl extends ListItem {
  label: string;
  color: string;
  path: PathSettings;
}

export const DEFAULT_CONFIG = {
  displayName: 'Zones State Panel Label',
  showLabel: true,
  filterSelfPaths: true,
  color: 'contrast',
  controls: [] as ZoneControl[]
} satisfies WidgetConfig;

export type ZonesStatePanelConfig = ConfigOf<typeof DEFAULT_CONFIG>;

const CONTROLS: ListOption<ZonesStatePanelConfig, ZoneControl> = {
  kind: 'list', key: 'controls', label: 'Controls', itemLabel: 'control',
  options: [
    { kind: 'text', key: 'label', label: 'Label', placeholder: 'Enter a display label...', required: true },
    { kind: 'color', key: 'color', label: 'Color' },
    { kind: 'path', key: 'path', spec: () => ({ pathType: 'number', zonesOnlyPaths: true }) }
  ],
  newItem: { label: '', color: 'contrast', path: NEW_PATH }
};

export const OPTIONS: WidgetOptions<ZonesStatePanelConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display' },
  { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  CONTROLS
];

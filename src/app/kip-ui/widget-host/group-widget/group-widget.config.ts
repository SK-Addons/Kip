import type { ConfigOf, WidgetConfig } from '../../../core/widget/widget-config';
import type { WidgetOptions } from '../../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Gauge Label',
  showLabel: true,
  centerLabel: false,
  color: 'contrast'
} satisfies WidgetConfig;

export type GroupConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<GroupConfig> = [
  {
    kind: 'group', label: 'Title', options: [
      { kind: 'toggle', key: 'centerLabel', label: 'Center Label' }
    ]
  }
];

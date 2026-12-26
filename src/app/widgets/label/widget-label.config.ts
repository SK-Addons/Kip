import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  title: 'Static Label',
  color: 'green',
  bgColor: 'grey',
  showBgColor: false,
  wordWrap: false
} satisfies WidgetConfig;

export type LabelConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<LabelConfig> = [
  {
    kind: 'group', section: 'appearance', options: [
      { kind: 'toggle', key: 'wordWrap', label: 'Word wrap' }
    ]
  },
  {
    kind: 'group', key: 'showBgColor', label: 'Background Color', options: [
      { kind: 'color', key: 'bgColor', label: 'Background Color' }
    ]
  }
];

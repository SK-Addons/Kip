import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Static Label',
  color: 'green',
  bgColor: 'grey',
  noBgColor: true,
  wordWrap: false
} satisfies WidgetConfig;

export type LabelConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<LabelConfig> = [
  {
    kind: 'group', label: 'Text', options: [
      { kind: 'toggle', key: 'wordWrap', label: 'Word wrap' }
    ]
  },
  {
    kind: 'group', label: 'Background', options: [
      { kind: 'toggle', key: 'noBgColor', label: 'Disable background color' },
      { kind: 'color', key: 'bgColor', label: 'Background Color', enabledWhen: config => !config.noBgColor }
    ]
  }
];

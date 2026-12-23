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
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  { kind: 'toggle', key: 'wordWrap', label: 'Word wrap' },
  { kind: 'toggle', key: 'noBgColor', label: 'Disable background color' },
  { kind: 'color', key: 'bgColor', label: 'Background Color' }
];

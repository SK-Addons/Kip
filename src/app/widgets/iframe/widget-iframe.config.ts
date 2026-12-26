import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  widgetUrl: '',
  allowInput: false
} satisfies WidgetConfig;

export type IframeConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<IframeConfig> = [
  {
    kind: 'group', label: 'Page',
    hint: 'Allow Input lets touch, mouse and keyboard reach the embedded page. KIP\'s swipes from the edges and its keyboard shortcuts keep '
      + 'working over pages from the same address as KIP, such as Signal K webapps, but not over pages from other addresses.',
    options: [
      { kind: 'text', key: 'widgetUrl', label: 'URL', inputType: 'url', wide: true },
      { kind: 'toggle', key: 'allowInput', label: 'Allow Input', wide: true }
    ]
  }
];

import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  widgetUrl: '',
  allowInput: false
} satisfies WidgetConfig;

export type IframeConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<IframeConfig> = [
  { kind: 'text', key: 'widgetUrl', label: 'URL', placeholder: 'Enter URL to page/resource', inputType: 'url', wide: true },
  {
    kind: 'toggle', key: 'allowInput', wide: true,
    label: 'Allow touch, mouse and keyboard input on the embedded page. KIP\'s swipes from the edges and its keyboard shortcuts keep working over '
      + 'pages from the same address as KIP, such as Signal K webapps, but not over pages from other addresses.'
  }
];

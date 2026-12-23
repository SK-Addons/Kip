import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  widgetUrl: '',
  allowInput: false
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'text', key: 'widgetUrl', label: 'URL', placeholder: 'Enter URL to page/resource', inputType: 'url', wide: true },
  {
    kind: 'toggle', key: 'allowInput', wide: true,
    label: 'Allow touch, mouse and keyboard input on the embedded page. KIP\'s swipes from the edges and its keyboard shortcuts keep working over '
      + 'pages from the same address as KIP, such as Signal K webapps, but not over pages from other addresses.'
  }
];

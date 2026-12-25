import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-iframe.config';
import icon from './widget-iframe.icon.svg';

export const iframeWidget: WidgetDefinition = {
  selector: 'widget-iframe',
  name: 'Embed Webpage Viewer',
  description: 'Embeds external web-based applications—such as Grafana graphs or other Signal K apps—into your dashboard for seamless integration. Interaction is disabled by default but can be enabled.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Component',
  config,
  load: () => import('./widget-iframe.component').then(m => m.WidgetIframeComponent),
};

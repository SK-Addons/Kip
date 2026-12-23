import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-iframe.config';

export const iframeWidget: WidgetDefinition = {
  selector: 'widget-iframe',
  name: 'Embed Webpage Viewer',
  description: 'Embeds external web-based applications—such as Grafana graphs or other Signal K apps—into your dashboard for seamless integration. Interaction is disabled by default but can be enabled.',
  icon: 'embedWidget',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Component',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-iframe.component').then(m => m.WidgetIframeComponent),
};

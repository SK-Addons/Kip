import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG } from './widget-anchor-alarm.config';
import icon from './widget-anchor-alarm.icon.svg';

export const anchorAlarmWidget: WidgetDefinition = {
  selector: 'widget-anchor-alarm',
  name: "Anchor Watch",
  description: "Classic anchor monitoring focused on reliable server-side drift detection: configurable alarm radius, automatic radius calculation from rode/depth, intelligent anchor-position detection, position history, multiple warning/alarm types, GPS bow-offset compensation, plus REST API and Signal K PUT integration.",
  icon,
  minWidth: 6,
  minHeight: 8,
  defaultWidth: 6,
  defaultHeight: 14,
  category: 'Component',
  requiredPlugins: ['anchoralarm'],
  defaultConfig: DEFAULT_CONFIG,
  load: () => import('./widget-anchor-alarm.component').then(m => m.WidgetAnchorAlarmComponent),
};

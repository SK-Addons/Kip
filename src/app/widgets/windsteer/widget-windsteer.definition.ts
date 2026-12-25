import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-windsteer.config';
import icon from './widget-windsteer.icon.svg';

export const windsteerWidget: WidgetDefinition = {
  selector: 'widget-wind-steer',
  name: 'Windsteer',
  description: 'A wind steering display that combines wind, wind sectors, heading, course over ground and next waypoint information.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Component',
  config,
  automaticHistory: false,
  load: () => import('./widget-windsteer.component').then(m => m.WidgetWindComponent),
};

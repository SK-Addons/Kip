import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-windsteer.config';
import icon from './widget-windsteer.icon.svg';

export const windsteerWidget: WidgetDefinition = {
  selector: 'widget-wind-steer',
  name: 'Windsteer',
  description: 'A wind steering display that combines wind, wind sectors, heading, course over ground and next waypoint information.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Component',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-windsteer.component').then(m => m.WidgetWindComponent),
};

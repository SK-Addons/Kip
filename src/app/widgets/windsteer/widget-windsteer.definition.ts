import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG } from './widget-windsteer.config';

export const windsteerWidget: WidgetDefinition = {
  selector: 'widget-wind-steer',
  name: 'Windsteer',
  description: 'A wind steering display that combines wind, wind sectors, heading, course over ground and next waypoint information.',
  icon: 'windsteeringWidget',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Component',
  defaultConfig: DEFAULT_CONFIG,
  load: () => import('./widget-windsteer.component').then(m => m.WidgetWindComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-position.config';
import icon from './widget-position.icon.svg';

export const positionWidget: WidgetDefinition = {
  selector: 'widget-position',
  name: 'Position',
  description: 'Displays latitude and longitude for location tracking and navigation.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Core',
  config,
  automaticHistory: false,
  load: () => import('./widget-position.component').then(m => m.WidgetPositionComponent),
};

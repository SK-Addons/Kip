import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-position.config';
import icon from './widget-position.icon.svg';

export const positionWidget: WidgetDefinition = {
  selector: 'widget-position',
  name: 'Position',
  description: 'Displays latitude and longitude for location tracking and navigation.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-position.component').then(m => m.WidgetPositionComponent),
};

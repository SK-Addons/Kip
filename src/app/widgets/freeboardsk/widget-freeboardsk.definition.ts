import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG } from './widget-freeboardsk.config';
import icon from './widget-freeboardsk.icon.svg';

export const freeboardskWidget: WidgetDefinition = {
  selector: 'widget-freeboardsk',
  name: 'Freeboard-SK',
  description: 'Adds the Freeboard-SK chart plotter as a widget with automatic sign-in to your dashboard.',
  icon,
  minWidth: 6,
  minHeight: 8,
  defaultWidth: 6,
  defaultHeight: 14,
  category: 'Component',
  requiredPlugins: ['freeboard-sk', 'tracks', 'resources-provider', 'course-provider'],
  defaultConfig: DEFAULT_CONFIG,
  load: () => import('./widget-freeboardsk.component').then(m => m.WidgetFreeboardskComponent),
};

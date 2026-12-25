import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-tutorial.config';
import icon from './widget-tutorial.icon.svg';

export const tutorialWidget: WidgetDefinition = {
  selector: 'widget-tutorial',
  name: 'Tutorial',
  description: 'An instructional widget that guides new users through basic navigation, gestures, and dashboard editing steps.',
  icon,
  minWidth: 4,
  minHeight: 4,
  category: 'Component',
  config,
  load: () => import('./widget-tutorial.component').then(m => m.WidgetTutorialComponent),
};

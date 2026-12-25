import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-text.config';
import icon from './widget-text.icon.svg';

export const textWidget: WidgetDefinition = {
  selector: 'widget-text',
  name: 'Text',
  description: 'Displays text data with a customizable color formatting option.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Core',
  config,
  load: () => import('./widget-text.component').then(m => m.WidgetTextComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-text.config';
import icon from './widget-text.icon.svg';

export const textWidget: WidgetDefinition = {
  selector: 'widget-text',
  name: 'Text',
  description: 'Displays text data with a customizable color formatting option.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-text.component').then(m => m.WidgetTextComponent),
};

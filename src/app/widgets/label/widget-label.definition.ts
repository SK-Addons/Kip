import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-label.config';
import icon from './widget-label.icon.svg';

export const labelWidget: WidgetDefinition = {
  selector: 'widget-label',
  name: 'Static Label',
  description: 'A static text widget that allows you to add customizable labels to your dashboard, helping to organize and clarify your layout effectively.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-label.component').then(m => m.WidgetLabelComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-datetime.config';
import icon from './widget-datetime.icon.svg';

export const datetimeWidget: WidgetDefinition = {
  selector: 'widget-datetime',
  name: 'Date & Time',
  description: 'Displays date and time data with fully custom formatting options and timezone correction.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-datetime.component').then(m => m.WidgetDatetimeComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-datetime.config';
import icon from './widget-datetime.icon.svg';

export const datetimeWidget: WidgetDefinition = {
  selector: 'widget-datetime',
  name: 'Date & Time',
  description: 'Displays date and time data with fully custom formatting options and timezone correction.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Core',
  config,
  load: () => import('./widget-datetime.component').then(m => m.WidgetDatetimeComponent),
};

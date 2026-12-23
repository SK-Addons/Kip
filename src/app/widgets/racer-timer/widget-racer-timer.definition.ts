import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-racer-timer.config';
import icon from './widget-racer-timer.icon.svg';

export const racerTimerWidget: WidgetDefinition = {
  selector: 'widget-racer-timer',
  name: 'Racer - Start Timer',
  description: 'An advanced racing countdown timer that indicates OCS (On Course Side) status. Set the start line, choose or adjust the duration, or specify the exact start time. Automatically switches to the target dashboard at the start unless over early.',
  icon,
  minWidth: 4,
  minHeight: 4,
  defaultWidth: 4,
  defaultHeight: 4,
  requiredPlugins: ['signalk-racer'],
  category: 'Racing',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-racer-timer.component').then(m => m.WidgetRacerTimerComponent),
};

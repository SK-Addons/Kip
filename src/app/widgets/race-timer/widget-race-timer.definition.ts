import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-race-timer.config';
import icon from './widget-race-timer.icon.svg';

export const raceTimerWidget: WidgetDefinition = {
  selector: 'widget-racetimer',
  name: 'Countdown Timer',
  description: 'A simple race start countdown timer that can be started, paused, synced, reset, and configured for duration.',
  icon,
  minWidth: 4,
  minHeight: 4,
  defaultWidth: 6,
  defaultHeight: 7,
  category: 'Racing',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-race-timer.component').then(m => m.WidgetRaceTimerComponent),
};

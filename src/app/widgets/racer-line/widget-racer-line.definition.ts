import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-racer-line.config';
import icon from './widget-racer-line.icon.svg';

export const racerLineWidget: WidgetDefinition = {
  selector: 'widget-racer-line',
  name: 'Racer - Start Line Insight',
  description: 'Gain a tactical advantage for racing starts: set and adjust the port and starboard ends of the start line, see your distance to the line, the favored end, and how much the line is favored or unfavored. Includes visual integration with Freeboard SK for interactive line adjustment and display.',
  icon,
  minWidth: 4,
  minHeight: 4,
  defaultWidth: 4,
  defaultHeight: 4,
  requiredPlugins: ['signalk-racer'],
  category: 'Racing',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-racer-line.component').then(m => m.WidgetRacerLineComponent),
};

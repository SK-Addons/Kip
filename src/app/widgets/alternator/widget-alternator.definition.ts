import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-alternator.config';
import icon from './widget-alternator.icon.svg';

export const alternatorWidget: WidgetDefinition = {
  selector: 'widget-alternator',
  name: 'Alternator',
  description: 'Monitor alternator output and charging performance with voltage, current, power, revolutions and temperature metrics.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 6,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-alternator.component').then(m => m.WidgetAlternatorComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-alternator.config';
import icon from './widget-alternator.icon.svg';

export const alternatorWidget: WidgetDefinition = {
  selector: 'widget-alternator',
  name: 'Alternator',
  description: 'Monitor alternator output and charging performance with voltage, current, power, revolutions and temperature metrics.',
  icon,
  minHeight: 2,
  defaultWidth: 6,
  category: 'Gauge',
  config,
  load: () => import('./widget-alternator.component').then(m => m.WidgetAlternatorComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-alternator.config';
import icon from './widget-alternator.icon.svg';

export const alternatorWidget: WidgetDefinition = {
  selector: 'widget-alternator',
  name: 'Alternator',
  description: 'Shows the current of your alternators against their rating, with their temperature, voltage, power, field drive and speed.',
  icon,
  minHeight: 2,
  defaultWidth: 6,
  category: 'Gauge',
  config,
  load: () => import('./widget-alternator.component').then(m => m.WidgetAlternatorComponent),
};

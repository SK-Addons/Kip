import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-gauge-steel.config';
import icon from './widget-gauge-steel.icon.svg';

export const gaugeSteelWidget: WidgetDefinition = {
  selector: 'widget-gauge-steel',
  name: 'Classic Steel',
  description: 'A traditional steel looking linear & radial gauges replica that supports range sizes and zones highlights.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-gauge-steel.component').then(m => m.WidgetSteelGaugeComponent),
};

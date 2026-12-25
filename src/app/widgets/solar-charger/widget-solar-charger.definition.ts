import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-solar-charger.config';
import icon from './widget-solar-charger.icon.svg';

export const solarChargerWidget: WidgetDefinition = {
  selector: 'widget-solar-charger',
  name: 'Solar Charger',
  description: 'Track solar generation and charging performance at a glance with live panel output, battery-side metrics, and clear charger and relay status indicators.',
  icon,
  minHeight: 2,
  defaultWidth: 6,
  category: 'Gauge',
  config,
  load: () => import('./widget-solar-charger.component').then(m => m.WidgetSolarChargerComponent),
};

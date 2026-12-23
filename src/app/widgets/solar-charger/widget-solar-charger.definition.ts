import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-solar-charger.config';
import icon from './widget-solar-charger.icon.svg';

export const solarChargerWidget: WidgetDefinition = {
  selector: 'widget-solar-charger',
  name: 'Solar Charger',
  description: 'Track solar generation and charging performance at a glance with live panel output, battery-side metrics, and clear charger and relay status indicators.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 6,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-solar-charger.component').then(m => m.WidgetSolarChargerComponent),
};

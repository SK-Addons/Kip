import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-charger.config';
import icon from './widget-charger.icon.svg';

export const chargerWidget: WidgetDefinition = {
  selector: 'widget-charger',
  name: 'AC/DC Charger',
  description: 'Track charger output and charging state with voltage, current, power, and temperature monitoring, including real-time charging stage indicators.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 6,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-charger.component').then(m => m.WidgetChargerComponent),
};

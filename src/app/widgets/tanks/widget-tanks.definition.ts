import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-tanks.config';
import icon from './widget-tanks.icon.svg';

export const tanksWidget: WidgetDefinition = {
  selector: 'widget-tanks',
  name: 'Tank Levels',
  description: 'Monitor the levels of your tanks for different types of fluids, with volume and capacity, as gauges or bars. Tanks are found automatically.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 6,
  defaultHeight: 5,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-tanks.component').then(m => m.WidgetTanksComponent),
};

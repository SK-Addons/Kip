import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-windtrends-chart.config';
import icon from './widget-windtrends-chart.icon.svg';

export const windtrendsChartWidget: WidgetDefinition = {
  selector: 'widget-windtrends-chart',
  name: 'Wind Trends',
  description: 'A real-time wind trends graph with dual axes for direction and speed. Displays live values and simple moving averages over the current period’s average.',
  icon,
  minWidth: 8,
  minHeight: 6,
  defaultWidth: 10,
  defaultHeight: 8,
  category: 'Racing',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-windtrends-chart.component').then(m => m.WidgetWindTrendsChartComponent),
};

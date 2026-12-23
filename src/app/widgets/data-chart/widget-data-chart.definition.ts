import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-data-chart.config';
import icon from './widget-data-chart.icon.svg';

export const dataChartWidget: WidgetDefinition = {
  selector: 'widget-data-chart',
  name: 'Realtime Data Chart',
  description: 'Visualizes data on a real-time chart with multiple preconfigured series including actuals, SMA and period overall averages and Min/Max. Requires the KIP Dataset to be configured.',
  icon,
  minWidth: 2,
  minHeight: 3,
  defaultWidth: 6,
  defaultHeight: 6,
  category: 'Component',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-data-chart.component').then(m => m.WidgetDataChartComponent),
};

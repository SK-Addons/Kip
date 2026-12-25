import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-data-chart.config';
import icon from './widget-data-chart.icon.svg';

export const dataChartWidget: WidgetDefinition = {
  selector: 'widget-data-chart',
  name: 'Realtime Data Chart',
  description: 'Visualizes data on a real-time chart with multiple preconfigured series including actuals, SMA and period overall averages and Min/Max. Requires the KIP Dataset to be configured.',
  icon,
  defaultWidth: 6,
  category: 'Component',
  config,
  load: () => import('./widget-data-chart.component').then(m => m.WidgetDataChartComponent),
};

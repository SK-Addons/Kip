import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-simple-linear.config';

export const simpleLinearWidget: WidgetDefinition = {
  selector: 'widget-simple-linear',
  name: "Compact Linear",
  description: "A simple horizontal linear gauge with a large value label offering a clean, compact modern look.",
  icon: 'simpleLinearGauge',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-simple-linear.component').then(m => m.WidgetSimpleLinearComponent),
};

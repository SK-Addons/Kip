import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-simple-linear.config';
import icon from './widget-simple-linear.icon.svg';

export const simpleLinearWidget: WidgetDefinition = {
  selector: 'widget-simple-linear',
  name: "Compact Linear",
  description: "A simple horizontal linear gauge with a large value label offering a clean, compact modern look.",
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-simple-linear.component').then(m => m.WidgetSimpleLinearComponent),
};

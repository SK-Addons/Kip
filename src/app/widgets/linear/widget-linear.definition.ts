import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-linear.config';
import icon from './widget-linear.icon.svg';

export const linearWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-linear',
  name: 'Linear',
  description: 'A horizontal or vertical linear gauge that supports zone highlighting.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-linear.component').then(m => m.WidgetLinearComponent),
};

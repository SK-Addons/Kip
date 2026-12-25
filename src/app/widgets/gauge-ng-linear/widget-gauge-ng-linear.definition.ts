import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-gauge-ng-linear.config';
import icon from './widget-gauge-ng-linear.icon.svg';

export const gaugeNgLinearWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-linear',
  name: 'Linear',
  description: 'A horizontal or vertical linear gauge that supports zone highlighting.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-gauge-ng-linear.component').then(m => m.WidgetGaugeNgLinearComponent),
};

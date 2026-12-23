import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-gauge-ng-linear.config';

export const gaugeNgLinearWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-linear',
  name: 'Linear',
  description: 'A horizontal or vertical linear gauge that supports zone highlighting.',
  icon: 'linearGauge',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-gauge-ng-linear.component').then(m => m.WidgetGaugeNgLinearComponent),
};

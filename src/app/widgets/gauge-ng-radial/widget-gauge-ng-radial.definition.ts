import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-gauge-ng-radial.config';
import icon from './widget-gauge-ng-radial.icon.svg';

export const gaugeNgRadialWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-radial',
  name: 'Radial',
  description: 'A radial gauge with configurable capacity and measurement dials plus zone highlighting.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-gauge-ng-radial.component').then(m => m.WidgetGaugeNgRadialComponent),
};

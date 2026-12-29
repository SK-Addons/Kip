import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-radial.config';
import icon from './widget-radial.icon.svg';

export const radialWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-radial',
  name: 'Radial',
  description: 'A radial gauge with configurable capacity and measurement dials plus zone highlighting.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-radial.component').then(m => m.WidgetRadialComponent),
};

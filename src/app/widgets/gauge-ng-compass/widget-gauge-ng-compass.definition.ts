import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-gauge-ng-compass.config';
import icon from './widget-gauge-ng-compass.icon.svg';

export const gaugeNgCompassWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-compass',
  name: 'Compass',
  description: 'A faceplate or card-style rotating compass gauge with multiple cardinal point indicator options.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-gauge-ng-compass.component').then(m => m.WidgetGaugeNgCompassComponent),
};

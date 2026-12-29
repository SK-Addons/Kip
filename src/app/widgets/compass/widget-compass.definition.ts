import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-compass.config';
import icon from './widget-compass.icon.svg';

export const compassWidget: WidgetDefinition = {
  selector: 'widget-gauge-ng-compass',
  name: 'Compass',
  description: 'A faceplate or card-style rotating compass gauge with multiple cardinal point indicator options.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-compass.component').then(m => m.WidgetCompassComponent),
};

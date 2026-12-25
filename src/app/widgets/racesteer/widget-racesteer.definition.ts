import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-racesteer.config';
import icon from './widget-racesteer.icon.svg';

export const racesteerWidget: WidgetDefinition = {
  selector: 'widget-racesteer',
  name: 'Racesteer (BETA)',
  description: 'A dynamic race steering display that fuses polar performance data with live conditions to guide optimal steering, tacking, and gybing angles for maximum speed. Instantly compare performance against competition polars for smarter tactical decisions.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Racing',
  requiredPlugins: ['signalk-polar-performance-plugin'],
  config,
  automaticHistory: false,
  load: () => import('./widget-racesteer.component').then(m => m.WidgetRacesteerComponent),
};

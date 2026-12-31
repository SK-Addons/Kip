import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-clinometer.config';
import icon from './widget-clinometer.icon.svg';

export const clinometerWidget: WidgetDefinition = {
  selector: 'widget-heel-gauge', // its first name: saved dashboards hold it
  name: 'Clinometer',
  description: 'Dual-scale heel angle indicator combining a high‑precision ±5° fine level with a wide ±40° coarse arc for fast trim tuning and broader heel / sea‑state monitoring.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Gauge',
  config,
  load: () => import('./widget-clinometer.component').then(m => m.WidgetClinometerComponent),
};

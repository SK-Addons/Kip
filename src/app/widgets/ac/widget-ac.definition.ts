import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-ac.config';
import icon from './widget-ac.icon.svg';

export const acWidget: WidgetDefinition = {
  selector: 'widget-ac',
  name: 'AC Monitor',
  description: 'Shore power, generator and inverter output: power, current against your breaker or inverter limit, volts and frequency, per phase for three-phase sources. Sources are found automatically; limits and alerts come from Signal K.',
  icon,
  minHeight: 2,
  defaultWidth: 6,
  category: 'Gauge',
  config,
  load: () => import('./widget-ac.component').then(m => m.WidgetAcComponent),
};

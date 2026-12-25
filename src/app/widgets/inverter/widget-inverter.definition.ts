import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-inverter.config';
import icon from './widget-inverter.icon.svg';

export const inverterWidget: WidgetDefinition = {
  selector: 'widget-inverter',
  name: 'Inverter',
  description: 'Inverters and inverter/chargers: battery DC in, AC power out, output current against the inverter rating, shore input with its current limit, temperature and mode. Units are found automatically; ratings and alerts come from Signal K.',
  icon,
  minHeight: 2,
  defaultWidth: 6,
  category: 'Gauge',
  config,
  load: () => import('./widget-inverter.component').then(m => m.WidgetInverterComponent),
};

import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-bms.config';
import icon from './widget-bms.icon.svg';

export const bmsWidget: WidgetDefinition = {
  selector: 'widget-bms',
  name: 'Battery Monitor',
  description: 'Displays battery banks and individual batteries with aggregated bank totals plus per-battery detail cards. See key BMS values such as state of charge, current, voltage, power, temperature, capacity, and time remaining for a clearer view of overall bank health and individual battery status.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 6,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-bms.component').then(m => m.WidgetBmsComponent),
};

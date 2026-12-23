import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-gauge-steel.config';

export const gaugeSteelWidget: WidgetDefinition = {
  selector: 'widget-gauge-steel',
  name: 'Classic Steel',
  description: 'A traditional steel looking linear & radial gauges replica that supports range sizes and zones highlights.',
  icon: 'steelGauge',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-gauge-steel.component').then(m => m.WidgetSteelGaugeComponent),
};

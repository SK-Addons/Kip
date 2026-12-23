import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-heel-gauge.config';

export const heelGaugeWidget: WidgetDefinition = {
  selector: 'widget-heel-gauge',
  name: 'Heel Gauge',
  description: 'Dual-scale heel angle indicator combining a high‑precision ±5° fine level with a wide ±40° coarse arc for fast trim tuning and broader heel / sea‑state monitoring.',
  icon: 'level',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-heel-gauge.component').then(m => m.WidgetHeelGaugeComponent),
};

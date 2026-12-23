import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-horizon.config';
import icon from './widget-horizon.icon.svg';

export const horizonWidget: WidgetDefinition = {
  selector: 'widget-horizon',
  name: 'Pitch & Heel',
  description: 'Pitch and heel on arc scales around a small sailboat that moves with the boat, with live readings and the range of motion of the last minute.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-horizon.component').then(m => m.WidgetHorizonComponent),
};

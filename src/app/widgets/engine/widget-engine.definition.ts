import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-engine.config';
import icon from './widget-engine.icon.svg';

export const engineWidget: WidgetDefinition = {
  selector: 'widget-engine',
  name: 'Engine Monitor',
  description: 'Monitor one or more engines with their key readings and alarms. Choose from several layouts. Engines are found automatically.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 6,
  defaultHeight: 6,
  category: 'Gauge',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-engine.component').then(m => m.WidgetEngineComponent),
};

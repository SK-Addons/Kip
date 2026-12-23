import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-numeric.config';
import icon from './widget-numeric.icon.svg';

export const numericWidget: WidgetDefinition = {
  selector: 'widget-numeric',
  name: 'Numeric',
  description: 'Displays numeric data in a clear and concise format, with options to show minimum and/or maximum recorded values. Includes an optional background minichart for quick visual trend insights.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-numeric.component').then(m => m.WidgetNumericComponent),
};

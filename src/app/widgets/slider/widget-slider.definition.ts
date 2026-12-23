import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-slider.config';
import icon from './widget-slider.icon.svg';

export const sliderWidget: WidgetDefinition = {
  selector: 'widget-slider',
  name: 'Slider',
  description: 'A Digital Switching range slider that allows users to adjust values, such as controlling lighting intensity or audio volume from 0% to 100%.',
  icon,
  minWidth: 2,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 4,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-slider.component').then(m => m.WidgetSliderComponent),
};

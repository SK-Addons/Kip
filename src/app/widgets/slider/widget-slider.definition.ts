import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-slider.config';
import icon from './widget-slider.icon.svg';

export const sliderWidget: WidgetDefinition = {
  selector: 'widget-slider',
  name: 'Slider',
  description: 'A Digital Switching range slider that allows users to adjust values, such as controlling lighting intensity or audio volume from 0% to 100%.',
  icon,
  minHeight: 2,
  defaultHeight: 4,
  category: 'Core',
  config,
  automaticHistory: false,
  hasControls: true,
  load: () => import('./widget-slider.component').then(m => m.WidgetSliderComponent),
};

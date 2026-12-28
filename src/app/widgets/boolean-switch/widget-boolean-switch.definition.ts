import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-boolean-switch.config';
import icon from './widget-boolean-switch.icon.svg';

export const booleanSwitchWidget: WidgetDefinition = {
  selector: 'widget-boolean-switch',
  name: 'Switch Panel',
  description: 'A Digital Switching panel group with multiple controls including toggle switches, indicator lights, and press buttons to send Signal K paths values and other operations.',
  icon,
  minWidth: 1,
  minHeight: 2,
  category: 'Core',
  config,
  hasControls: true,
  load: () => import('./widget-boolean-switch.component').then(m => m.WidgetBooleanSwitchComponent),
};

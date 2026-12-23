import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-boolean-switch.config';

export const booleanSwitchWidget: WidgetDefinition = {
  selector: 'widget-boolean-switch',
  name: 'Switch Panel',
  description: 'A Digital Switching panel group with multiple controls including toggle switches, indicator lights, and press buttons to send Signal K paths values and other operations.',
  icon: 'switchpanelWidget',
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-boolean-switch.component').then(m => m.WidgetBooleanSwitchComponent),
};

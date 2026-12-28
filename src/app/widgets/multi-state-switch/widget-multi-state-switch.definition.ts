import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-multi-state-switch.config';
import icon from './widget-multi-state-switch.icon.svg';

export const multiStateSwitchWidget: WidgetDefinition = {
  selector: 'widget-multi-state-switch',
  name: 'Multi-State Switch',
  description: 'Lists all available device/path operating modes/states (e.g., On, Off, Charge Only, Invert Only), highlights the current state, and lets you select a new state to send to the device and see the result.',
  icon,
  minHeight: 2,
  defaultHeight: 4,
  category: 'Core',
  config,
  hasControls: true,
  load: () => import('./widget-multi-state-switch.component').then(m => m.WidgetMultiStateSwitchComponent),
};

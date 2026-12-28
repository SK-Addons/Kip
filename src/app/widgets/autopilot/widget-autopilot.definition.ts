import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-autopilot.config';
import icon from './widget-autopilot.icon.svg';

export const autopilotWidget: WidgetDefinition = {
  selector: 'widget-autopilot',
  name: 'Autopilot Head',
  description: 'Provides typical autopilot controls for Signal K v1 & v2 Autopilot API devices. Requires a compatible hardware-specific Autopilot plugin for full functionality.',
  icon,
  minWidth: 3,
  minHeight: 9,
  defaultHeight: 10,
  category: 'Component',
  anyOfPlugins: ['autopilot', 'pypilot-autopilot-provider'],
  config,
  automaticHistory: false,
  hasControls: true,
  load: () => import('./widget-autopilot.component').then(m => m.WidgetAutopilotComponent),
};

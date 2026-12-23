import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-autopilot.config';
import icon from './widget-autopilot.icon.svg';

export const autopilotWidget: WidgetDefinition = {
  selector: 'widget-autopilot',
  name: 'Autopilot Head',
  description: 'Provides typical autopilot controls for Signal K v1 & v2 Autopilot API devices. Requires a compatible hardware-specific Autopilot plugin for full functionality.',
  icon,
  minWidth: 3,
  minHeight: 9,
  defaultWidth: 4,
  defaultHeight: 10,
  category: 'Component',
  anyOfPlugins: ['autopilot', 'pypilot-autopilot-provider'],
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-autopilot.component').then(m => m.WidgetAutopilotComponent),
};

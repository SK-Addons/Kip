import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './widget-zones-state-panel.config';
import icon from './widget-zones-state-panel.icon.svg';

export const zonesStatePanelWidget: WidgetDefinition = {
  selector: 'widget-zones-state-panel',
  name: 'Zones State Panel',
  description: 'See at a glance if all is well on board. Choose what to watch, such as depth or engine temperature, and each row shows its state, from Normal to Emergency. Uses the zones you set in Signal K.',
  icon,
  minWidth: 1,
  minHeight: 2,
  defaultWidth: 4,
  defaultHeight: 6,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
  load: () => import('./widget-zones-state-panel.component').then(m => m.WidgetZonesStatePanelComponent),
};

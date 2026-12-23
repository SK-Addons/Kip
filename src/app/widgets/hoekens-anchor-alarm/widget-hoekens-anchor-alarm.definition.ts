import type { WidgetDefinition } from '../../core/widget/widget-definition';
import { DEFAULT_CONFIG } from './widget-hoekens-anchor-alarm.config';
import icon from './widget-hoekens-anchor-alarm.icon.svg';

export const hoekensAnchorAlarmWidget: WidgetDefinition = {
  selector: 'widget-hoekens-anchor-alarm',
  name: "Hoeken's Anchor Alarm",
  description: "Map-first anchor alarm experience for Signal K with advanced watch-zone tools (circle, sector, polygon), interactive setup, tracks/fleet overlays, scope calculator, and optional engine-start auto-silence for practical onboard use.",
  icon,
  minWidth: 6,
  minHeight: 8,
  defaultWidth: 6,
  defaultHeight: 14,
  category: 'Component',
  requiredPlugins: ['hoekens-anchor-alarm'],
  defaultConfig: DEFAULT_CONFIG,
  load: () => import('./widget-hoekens-anchor-alarm.component').then(m => m.WidgetHoekensAnchorAlarmComponent),
};

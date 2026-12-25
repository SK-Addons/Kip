import type { WidgetDefinition } from '../../core/widget/widget-definition';
import * as config from './widget-ais-radar.config';
import icon from './widget-ais-radar.icon.svg';

export const aisRadarWidget: WidgetDefinition = {
  selector: 'widget-ais-radar',
  name: 'AIS Radar',
  description: 'Displays AIS targets with range rings, interactive target details, and quick zoom and filtering controls.',
  icon,
  minWidth: 4,
  minHeight: 4,
  defaultWidth: 5,
  defaultHeight: 8,
  category: 'Component',
  //anyOfPlugins: ['signalk-ais-target-prioritizer'],
  config,
  load: () => import('./widget-ais-radar.component').then(m => m.WidgetAisRadarComponent),
};

import type { WidgetDefinition } from '../../../core/widget/widget-definition';
import { DEFAULT_CONFIG, OPTIONS } from './group-widget.config';
import icon from './group-widget.icon.svg';

/** The group of widgets, which the dashboard grid creates itself: it has no component to load. */
export const groupWidget: WidgetDefinition = {
  selector: 'group-widget',
  name: 'Container',
  description: 'A titled frame that keeps related widgets together. Drag widgets in and out of it. Moving the container moves all its widgets.',
  icon,
  minWidth: 3,
  minHeight: 4,
  defaultWidth: 8,
  defaultHeight: 12,
  category: 'Core',
  defaultConfig: DEFAULT_CONFIG,
  options: OPTIONS,
};

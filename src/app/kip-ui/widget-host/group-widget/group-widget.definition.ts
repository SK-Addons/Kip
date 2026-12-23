import type { WidgetDefinition } from '../../../core/widget/widget-definition';

/** The group of widgets, which the dashboard grid creates itself: it has no component to load. */
export const groupWidget: WidgetDefinition = {
  selector: 'group-widget',
  name: 'Container',
  description: 'A titled frame that keeps related widgets together. Drag widgets in and out of it. Moving the container moves all its widgets.',
  icon: 'groupWidget',
  minWidth: 3,
  minHeight: 4,
  defaultWidth: 8,
  defaultHeight: 12,
  category: 'Core',
  defaultConfig: {
    displayName: 'Gauge Label',
    showLabel: true,
    centerLabel: false,
    color: 'contrast'
  },
  options: [
    { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
    { kind: 'toggle', key: 'showLabel', label: 'Show Label' },
    { kind: 'toggle', key: 'centerLabel', label: 'Center Label' },
    { kind: 'color', key: 'color', label: 'Color', wide: true }
  ],
};

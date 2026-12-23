import { InjectionToken, Type } from '@angular/core';
import type { WidgetConfig } from './widget-config';
import type { WidgetOptions } from './widget-options';

export const WIDGET_CATEGORIES = ['Core', 'Gauge', 'Component', 'Racing'] as const;
export type TWidgetCategories = typeof WIDGET_CATEGORIES[number];

/**
 * What a widget tells KIP about itself. Each widget has one, in the `.definition.ts` file of its folder, listed in
 * `widgets/widget-registry.ts`. KIP reads them all at startup, so a definition never imports its component: `load`
 * does, when the widget is first shown.
 *
 * @example
 * import icon from './widget-text.icon.svg';
 *
 * export const textWidget: WidgetDefinition = {
 *   selector: 'widget-text',
 *   name: 'Text',
 *   description: 'Displays text data with a customizable color formatting option.',
 *   icon,
 *   category: 'Core',
 *   minWidth: 1,
 *   minHeight: 2,
 *   defaultWidth: 4,
 *   defaultHeight: 6,
 *   defaultConfig: DEFAULT_CONFIG,
 *   load: () => import('./widget-text.component').then(m => m.WidgetTextComponent),
 * };
 */
export interface WidgetDefinition {
  /** The component's selector. Saved dashboards hold it as the widget's type: it never changes. */
  selector: string;
  /** Its name in the Add Widget dialog: short and descriptive. */
  name: string;
  /** What it does, for the Add Widget dialog. */
  description: string;
  /** Its icon in the Add Widget dialog: the text of the `.icon.svg` file of its folder, imported by the definition. */
  icon: string;
  /** Its tab in the Add Widget dialog. */
  category: TWidgetCategories;
  /** Smallest size, in grid cells. */
  minWidth: number;
  minHeight: number;
  /** Size when added, in grid cells. */
  defaultWidth: number;
  defaultHeight: number;
  /** Signal K plugins that must all be enabled for the widget to work. */
  requiredPlugins?: string[];
  /** Signal K plugins of which the widget needs at least one, installed and enabled. */
  anyOfPlugins?: string[];
  /** Every config key of the widget, with its value when added. A saved config takes the keys it lacks from here. */
  defaultConfig: WidgetConfig;
  /** What the user can set, for the options dialog. */
  options?: WidgetOptions;
  /** Loads the widget's component, in a chunk of its own. Absent for the group, which the dashboard grid creates. */
  load?: () => Promise<Type<unknown>>;
}

/** The widgets of KIP: `WIDGET_REGISTRY`, provided at startup so that `core/` does not import the widgets. */
export const WIDGET_DEFINITIONS = new InjectionToken<readonly WidgetDefinition[]>('WIDGET_DEFINITIONS');

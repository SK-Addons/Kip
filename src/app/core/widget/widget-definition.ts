import { InjectionToken, Type } from '@angular/core';
import type { WidgetConfig } from './widget-config';
import type { WidgetOptions } from './widget-options';
import type { WidgetPaths } from './widget-paths';

export const WIDGET_CATEGORIES = ['Core', 'Gauge', 'Component', 'Racing'] as const;
export type TWidgetCategories = typeof WIDGET_CATEGORIES[number];

/**
 * What a widget tells KIP about itself. Each widget has one, in the `.definition.ts` file of its folder, listed in
 * `widgets/widget-registry.ts`. KIP reads them all at startup, so a definition never imports its component: `load`
 * does, when the widget is first shown.
 *
 * @example
 * import * as config from './widget-text.config';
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
 *   config,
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
  /** Smallest size, in grid cells: `WIDGET_SIZE` when absent. */
  minWidth?: number;
  minHeight?: number;
  /** Size when added, in grid cells: `WIDGET_SIZE` when absent, never under the smallest size. */
  defaultWidth?: number;
  defaultHeight?: number;
  /** Signal K plugins that must all be enabled for the widget to work. */
  requiredPlugins?: string[];
  /** Signal K plugins of which the widget needs at least one, installed and enabled. */
  anyOfPlugins?: string[];
  /** Its `.config.ts`, imported whole: `import * as config from './widget-x.config'`. */
  config: WidgetConfigFile;
  /** The KIP plugin does not record its numeric paths for its history, as it does for any other widget. */
  automaticHistory?: false;
  /** The user acts on the boat or the race through it (buttons, switches, a slider): when all its data is stale, the card keeps them readable. */
  hasControls?: true;
  /** Loads the widget's component, in a chunk of its own. Absent for the group, which the dashboard grid creates. */
  load?: () => Promise<Type<unknown>>;
}

/** What a widget's `.config.ts` exports for KIP. Its other exports (its config type, constants of its options) stay its own. */
export interface WidgetConfigFile {
  /** Every config key of the widget, with its value when added. A saved config takes the keys it lacks from here. */
  readonly DEFAULT_CONFIG: WidgetConfig;
  /** What the user can set, for the options dialog. */
  readonly OPTIONS?: WidgetOptions;
  /** What the widget says of its paths: code, never saved. */
  readonly PATHS?: WidgetPaths;
}

/** The size of a widget that does not give its own, in grid cells. */
export const WIDGET_SIZE = { minWidth: 2, minHeight: 3, defaultWidth: 4, defaultHeight: 6 } as const;

/**
 * The sizes of a widget, with `WIDGET_SIZE` for those it does not give. The size when added is never under the smallest.
 *
 * @param widget Its definition.
 * @returns Its smallest size and its size when added, in grid cells.
 * @example const { minWidth, defaultWidth } = widgetSize(numericWidget);
 */
export function widgetSize(widget: Pick<WidgetDefinition, keyof typeof WIDGET_SIZE>): Record<keyof typeof WIDGET_SIZE, number> {
  const minWidth = widget.minWidth ?? WIDGET_SIZE.minWidth;
  const minHeight = widget.minHeight ?? WIDGET_SIZE.minHeight;
  return {
    minWidth,
    minHeight,
    defaultWidth: Math.max(widget.defaultWidth ?? WIDGET_SIZE.defaultWidth, minWidth),
    defaultHeight: Math.max(widget.defaultHeight ?? WIDGET_SIZE.defaultHeight, minHeight)
  };
}

/** The widgets of KIP: `WIDGET_REGISTRY`, provided at startup so that `core/` does not import the widgets. */
export const WIDGET_DEFINITIONS = new InjectionToken<readonly WidgetDefinition[]>('WIDGET_DEFINITIONS');

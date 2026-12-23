import type { NgGridStackWidget } from 'gridstack/dist/angular';
import type { IWidget } from '../interfaces/widgets-interface';

/**
 * The widgets of a dashboard, those inside its groups included: a group comes before its widgets.
 *
 * @param nodes The dashboard's configuration, or several of them put together.
 * @returns The widgets with their config; a node that holds none is left out.
 * @example const widgets = widgetsOf(dashboard.configuration);
 */
export function widgetsOf(nodes: readonly NgGridStackWidget[] | null | undefined): IWidget[] {
  if (!Array.isArray(nodes)) return [];
  return (nodes as NgGridStackWidget[]).flatMap(node => {
    const widget = node?.props?.widgetProperties as IWidget | undefined;
    const children = widgetsOf(node?.subGridOpts?.children as NgGridStackWidget[] | undefined);
    return widget ? [widget, ...children] : children;
  });
}

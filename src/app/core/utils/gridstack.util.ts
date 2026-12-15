import type { GridItemHTMLElement } from 'gridstack';

/**
 * Drops the move that gridstack has ready for a widget while the finger or mouse button is still down.
 * Call it when something else takes over the gesture, such as a menu: without it, the widget keeps
 * following the pointer behind the menu. The widget can be moved again from the next press.
 *
 * @param element The widget's element, or any element inside it.
 * @example
 * cancelPendingWidgetMove(this.host.nativeElement);
 */
export function cancelPendingWidgetMove(element: Element): void {
  const item = element.closest<GridItemHTMLElement>('.grid-stack-item');
  if (!item) return;
  // Gridstack has no cancel call: setting up the widget's drag and drop again ends the current one.
  item.gridstackNode?.grid?.prepareDragDrop(item, true);
}

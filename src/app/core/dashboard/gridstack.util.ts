import { GridStackEngine, type GridItemHTMLElement, type GridStack, type GridStackNode } from 'gridstack';
import type { GridCompHTMLElement, GridItemCompHTMLElement, NgGridStackNode } from 'gridstack/dist/angular';

/**
 * Engine of a group's grid. Gridstack remembers the widgets' places for each number of columns, and brings
 * them back when a grid gets that width again. In a group, widgets stay where the user last put them.
 */
export class GroupGridEngine extends GridStackEngine {
  public override cacheLayout(): this { return this; }
  public override cacheOneLayout(): this { return this; }

  /**
   * Puts widgets in other cells, all at once and without any check. One by one, gridstack would push the widgets
   * that are still in the way.
   *
   * @param cells The cell of the top left corner of each widget. They must be free once all the widgets are there.
   * @example
   * engine.placeAll(new Map([[node, { x: 2, y: 0 }]]));
   */
  public placeAll(cells: ReadonlyMap<GridStackNode, { x: number; y: number }>): void {
    this.batchUpdate();
    cells.forEach((cell, node) => Object.assign(node, cell, { _dirty: true })); // gridstack writes the dirty ones to the page
    this.batchUpdate(false, false); // no packing: it would bring widgets back up
  }
}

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

/**
 * Finds a widget of a running grid by its id, in the grid itself or in any group inside it.
 *
 * @param grid The grid to search.
 * @param id The widget's id (its UUID).
 * @returns The widget's grid item, or `undefined` when the grid has no such widget.
 * @example
 * const item = findGridItem(dashboardGrid, uuid);
 */
export function findGridItem(grid: GridStack, id: string): GridItemHTMLElement | undefined {
  for (const item of grid.getGridItems()) {
    const node = item.gridstackNode;
    if (node?.id === id) return item;
    const nested = node?.subGrid && findGridItem(node.subGrid, id);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * Lists the groups of a grid, with the groups inside them. A group always comes before the groups it holds.
 *
 * @param grid The grid to search.
 * @returns The groups' nodes.
 * @example
 * const groups = findGroups(dashboardGrid);
 */
export function findGroups(grid: GridStack): GridStackNode[] {
  return grid.engine.nodes.flatMap(node => node.subGrid ? [node, ...findGroups(node.subGrid)] : []);
}

/**
 * Gives the Angular view of a widget to the grid that shows it. Gridstack only moves the element when
 * a widget is dropped in another grid: the view stays with the first grid, and lives and dies with it.
 * Does nothing when the view is already in the right grid.
 *
 * @param node The widget's node, in the grid that shows it now.
 * @example
 * nodes.forEach(adoptWidgetView); // nodes of gridstack's `added` event
 */
export function adoptWidgetView(node: NgGridStackNode): void {
  const view = (node.el as GridItemCompHTMLElement | undefined)?._gridItemComp?.ref?.hostView;
  const container = (node.grid?.el as GridCompHTMLElement | undefined)?._gridComp?.container;
  if (!view || !container || container.indexOf(view) !== -1) return;
  container.insert(view);
}

/**
 * Finds the free place nearest to a cell for a widget that keeps its size, without pushing other widgets.
 *
 * @param grid The grid to search. It must have a fixed number of rows.
 * @param near The wanted cell, for the widget's top left corner.
 * @param size The widget's size in cells.
 * @param mustCover `true` to take only a place where the widget covers the wanted cell.
 * @returns The place's top left cell, or `null` when the grid has no free place of that size.
 * @example
 * const place = findNearestFreePlace(grid, { x: 3, y: 20 }, { w: 4, h: 5 });
 */
export function findNearestFreePlace(
  grid: GridStack,
  near: { x: number; y: number },
  size: { w: number; h: number },
  mustCover = false
): { x: number; y: number } | null {
  const firstX = mustCover ? Math.max(0, near.x - size.w + 1) : 0;
  const firstY = mustCover ? Math.max(0, near.y - size.h + 1) : 0;
  const lastX = Math.min(grid.getColumn() - size.w, mustCover ? near.x : Infinity);
  const lastY = Math.min((grid.opts.maxRow ?? 0) - size.h, mustCover ? near.y : Infinity);
  let nearest: { x: number; y: number } | null = null;
  let nearestDistance = Infinity;
  for (let y = firstY; y <= lastY; y++) {
    for (let x = firstX; x <= lastX; x++) {
      const distance = Math.hypot(x - near.x, y - near.y);
      if (distance < nearestDistance && grid.isAreaEmpty(x, y, size.w, size.h)) {
        nearest = { x, y };
        nearestDistance = distance;
      }
    }
  }
  return nearest;
}

/**
 * Lists the widgets and groups of a grid as they are read on the screen: from top to bottom, then from left to right.
 * What a group holds comes right after it.
 *
 * @param grid The grid to list.
 * @returns Their grid items.
 * @example
 * itemsInOrder(dashboardGrid)[0].focus();
 */
export function itemsInOrder(grid: GridStack): GridItemHTMLElement[] {
  return [...grid.getGridItems()]
    .sort(({ gridstackNode: a }, { gridstackNode: b }) => (a?.y ?? 0) - (b?.y ?? 0) || (a?.x ?? 0) - (b?.x ?? 0))
    .flatMap(item => [item, ...(item.gridstackNode?.subGrid ? itemsInOrder(item.gridstackNode.subGrid) : [])]);
}

/** Whether a widget can be at a place of its grid without touching another one. */
function isFreeFor(grid: GridStack, node: GridStackNode, place: { x: number; y: number; w: number; h: number }): boolean {
  return place.x >= 0 && place.y >= 0 && place.x + place.w <= grid.getColumn() && place.y + place.h <= (grid.opts.maxRow || Infinity)
    && !grid.engine.collide(node, place);
}

/**
 * Finds where a widget goes for one step in a direction: the next cell, or past the widgets in the way. It pushes none.
 *
 * @param grid The widget's grid. It must have a fixed number of rows.
 * @param node The widget's node.
 * @param dx The step across: -1, 0 or 1.
 * @param dy The step down: -1, 0 or 1.
 * @returns The cell of its top left corner, or `null` when there is no free place that way.
 * @example
 * const place = findNextPlace(grid, node, 1, 0); // to the right
 */
export function findNextPlace(grid: GridStack, node: GridStackNode, dx: number, dy: number): { x: number; y: number } | null {
  const { x = 0, y = 0, w = 1, h = 1 } = node;
  const steps = Math.max(grid.getColumn(), grid.opts.maxRow ?? 0);
  for (let step = 1; step <= steps; step++) {
    const place = { x: x + dx * step, y: y + dy * step };
    if (isFreeFor(grid, node, { ...place, w, h })) return place;
  }
  return null;
}

/**
 * Gives the size of a widget once its right or bottom side moves by one cell, within its limits and the free room.
 *
 * @param grid The widget's grid.
 * @param node The widget's node.
 * @param dw The change of width: -1, 0 or 1.
 * @param dh The change of height: -1, 0 or 1.
 * @returns The new size, or `null` when it cannot have it.
 * @example
 * const size = findNextSize(grid, node, 1, 0); // one column wider
 */
export function findNextSize(grid: GridStack, node: GridStackNode, dw: number, dh: number): { w: number; h: number } | null {
  const { x = 0, y = 0, minW = 1, minH = 1, maxW = Infinity, maxH = Infinity } = node;
  const [w, h] = [(node.w ?? 1) + dw, (node.h ?? 1) + dh];
  // A widget already outside its limits can still come back to them.
  const allowed = (dw < 0 ? w >= minW : !dw || w <= maxW) && (dh < 0 ? h >= minH : !dh || h <= maxH);
  return allowed && isFreeFor(grid, node, { x, y, w, h }) ? { w, h } : null;
}

/**
 * Tells the groups of a grid the height of its cells. The styles already draw both with the same height,
 * but gridstack keeps its own number in each grid to turn pointer moves into cells.
 *
 * @param grid The grid that holds the groups.
 * @example
 * syncGroupCellHeight(dashboardGrid); // before a drag or a resize
 */
export function syncGroupCellHeight(grid: GridStack): void {
  const height = grid.getCellHeight(true);
  findGroups(grid).forEach(({ subGrid }) => subGrid?.cellHeight(height));
}

/** The classes that gridstack puts on a widget, or on its resize control, once a finger has held it long enough. */
const ARMED_CLASSES = ['ui-draggable-armed', 'ui-resizable-armed'];

/**
 * Calls `onHold` each time a finger has held a widget of the grid long enough to move or resize it: gridstack sends no
 * event for it, only its classes say it.
 *
 * @param grid The element of the grid; the widgets of its groups count too.
 * @param onHold Called once per hold.
 * @returns A function that stops watching.
 * @example
 * const stop = watchGridHold(grid.el, signalDragHold);
 */
export function watchGridHold(grid: Element, onHold: () => void): () => void {
  // `classList`, not `className`: the latter is no string on an SVG element.
  const isArmed = (target: Node) => target instanceof Element && ARMED_CLASSES.some(name => target.classList.contains(name));
  const wasArmed = (classes: string | null) => ARMED_CLASSES.some(name => classes?.split(' ').includes(name));
  const observer = new MutationObserver(records => {
    if (records.some(record => isArmed(record.target) && !wasArmed(record.oldValue))) onHold();
  });
  observer.observe(grid, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  return () => observer.disconnect();
}

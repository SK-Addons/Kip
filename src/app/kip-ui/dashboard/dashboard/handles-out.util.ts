/**
 * Resize controls around a widget that is too small to hold them. `_grid-edit.scss` decides which widgets are too
 * small, and draws the controls: here, they are only shown and kept on the dashboard.
 */
const HANDLES_OUT_CLASS = 'kip-handles-out';
/** The corners that can resize a widget. `_grid-edit.scss` shows two of them on a touch screen, all four with a mouse. */
const CORNERS = ['ne', 'nw', 'se', 'sw'];

/** How far to move a range so that it starts and ends between two limits. */
function shiftInto(start: number, end: number, min: number, max: number): number {
  return Math.max(min - start, 0) + Math.min(max - end, 0);
}

/**
 * Tells if a widget is too small to hold its resize controls.
 *
 * @param item The widget's grid item, on a dashboard in edit mode.
 * @returns `true` when the widget shows no control of its own.
 * @example
 * if (isTooSmallForHandles(item)) showHandlesAround(item, dashboardElement);
 */
export function isTooSmallForHandles(item: HTMLElement): boolean {
  const content = item.querySelector(':scope > .grid-stack-item-content');
  return !!content && getComputedStyle(content).getPropertyValue('--kip-handles-fit').trim() === '0';
}

/**
 * Shows the resize controls of a small widget around it. A control that would leave the dashboard on one side moves
 * along the widget. One that would leave it on both sides is not shown: another one is at the opposite corner.
 *
 * The places are custom properties of the widget's item, not styles of the handles: gridstack makes new handles when
 * the widget's menu opens.
 *
 * @param item The widget's grid item.
 * @param dashboard The element that the controls must not leave.
 * @example
 * showHandlesAround(item, dashboardGrid.el);
 */
export function showHandlesAround(item: HTMLElement, dashboard: Element): void {
  item.classList.add(HANDLES_OUT_CLASS);
  const limits = dashboard.getBoundingClientRect();
  for (const corner of CORNERS) {
    const handle = item.querySelector(`:scope > .ui-resizable-${corner}`);
    if (!handle || getComputedStyle(handle).display === 'none') continue;
    const { left, right, top, bottom } = handle.getBoundingClientRect();
    const x = shiftInto(left, right, limits.left, limits.right);
    const y = shiftInto(top, bottom, limits.top, limits.bottom);
    if (x && y) {
      item.style.setProperty(`--kip-handle-${corner}-display`, 'none');
    } else if (x || y) {
      item.style.setProperty(`--kip-handle-${corner}-shift`, `${x}px ${y}px`);
    }
  }
}

/**
 * Puts the resize controls of a small widget away.
 *
 * @param item The widget's grid item.
 * @example
 * hideHandlesAround(item);
 */
export function hideHandlesAround(item: HTMLElement): void {
  item.classList.remove(HANDLES_OUT_CLASS);
  for (const corner of CORNERS) {
    item.style.removeProperty(`--kip-handle-${corner}-display`);
    item.style.removeProperty(`--kip-handle-${corner}-shift`);
  }
}

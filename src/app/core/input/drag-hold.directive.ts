import { booleanAttribute, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { vibrate } from '../platform/vibration.util';

/**
 * With a finger, the hold (ms) before a dragged item moves, the same as gridstack's on the dashboard: a quick swipe over
 * the items still scrolls them or opens the side menus. A mouse moves the item at once.
 */
export const TOUCH_DRAG_DELAY_MS = 300;
/** The `cdkDragStartDelay` of KIP's lists: the hold with a finger, none with a mouse. */
export const DRAG_START_DELAY = { touch: TOUCH_DRAG_DELAY_MS, mouse: 0 } as const;
/**
 * How far (px, across plus down) the finger may move during the hold: the CDK's drag start threshold. Further, it
 * scrolls and the item does not move.
 */
const HOLD_SLOP_PX = 5;
/** A short tick, as the systems give when a long press picks something up. */
const VIBRATION_MS = 15;

/**
 * Tells the user that the item under their finger can move now: the one feedback of every hold in KIP, the items of a
 * list and the widgets of the dashboard. The phone vibrates once (`vibrate()`); the look is the item's (`tile-held`).
 */
export function signalDragHold(): void {
  vibrate(VIBRATION_MS);
}

/**
 * Put beside `cdkDrag` with `DRAG_START_DELAY`: when a finger has held the item long enough to move it,
 * `signalDragHold()`. It gives the hold to the item's styles too (`--touch-drag-delay`, for `tile-held`).
 *
 * @example
 * <div cdkDrag [cdkDragStartDelay]="dragStartDelay" [kipDragHold]="canDrag()"></div>
 */
@Directive({
  selector: '[kipDragHold]',
  host: {
    '[style.--touch-drag-delay]': 'holdCss',
    '(pointerdown)': 'start($event)'
  }
})
export class DragHoldDirective {
  /** False while the item cannot be dragged. */
  public readonly enabled = input(true, { alias: 'kipDragHold', transform: booleanAttribute });

  protected readonly holdCss = `${TOUCH_DRAG_DELAY_MS}ms`;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private timer?: ReturnType<typeof setTimeout>;
  private origin?: { x: number; y: number };
  // The moves and the end of a hold are listened to only while a finger holds the item: as host listeners, every move of
  // a mouse over it would check its view.
  private readonly move = (event: PointerEvent): void => {
    if (this.origin && Math.abs(event.clientX - this.origin.x) + Math.abs(event.clientY - this.origin.y) >= HOLD_SLOP_PX) this.cancel();
  };
  private readonly end = (): void => this.cancel();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  protected start(event: PointerEvent): void {
    if (!this.enabled() || event.pointerType !== 'touch' || this.origin) return;
    this.origin = { x: event.clientX, y: event.clientY };
    this.element.addEventListener('pointermove', this.move, { passive: true });
    this.element.addEventListener('pointerup', this.end);
    this.element.addEventListener('pointercancel', this.end);
    this.timer = setTimeout(() => {
      this.cancel();
      signalDragHold();
    }, TOUCH_DRAG_DELAY_MS);
  }

  private cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.origin = undefined;
    this.element.removeEventListener('pointermove', this.move);
    this.element.removeEventListener('pointerup', this.end);
    this.element.removeEventListener('pointercancel', this.end);
  }
}

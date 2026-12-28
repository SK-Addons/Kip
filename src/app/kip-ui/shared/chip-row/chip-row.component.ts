import { afterNextRender, Component, DestroyRef, type ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';

/** The height of a line, for a mouse wheel that counts in lines (Firefox). */
const WHEEL_LINE_PX = 16;

/**
 * Filter chips on one row that scrolls, whatever its width. While chips are hidden on a side, they fade out there and an
 * arrow scrolls to them. A finger, a trackpad and a mouse wheel scroll the row too.
 *
 * @example
 * <chip-row name="categories">
 *   <mat-chip-listbox aria-label="Widget categories">…</mat-chip-listbox>
 * </chip-row>
 */
@Component({
  selector: 'chip-row',
  templateUrl: './chip-row.component.html',
  styleUrl: './chip-row.component.scss',
  imports: [KipResizeObserverDirective, MatIcon, MatIconButton]
})
export class ChipRowComponent {
  /** What the chips are, in the names of the arrows: "Scroll the categories left". */
  public readonly name = input.required<string>();

  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  /** Chips hidden on the left of the row, or on its right: their arrow shows. */
  protected readonly moreLeft = signal(false);
  protected readonly moreRight = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Its scroll and wheel are listened to outside the template: they would otherwise check the page at every frame, while
    // the arrows change only when a side starts or stops hiding chips.
    afterNextRender(() => {
      const row = this.row().nativeElement;
      const measure = (): void => this.measure();
      const wheel = (event: WheelEvent): void => this.wheel(event);
      row.addEventListener('scroll', measure, { passive: true });
      row.addEventListener('wheel', wheel, { passive: false }); // it stops the browser's own scroll
      destroyRef.onDestroy(() => {
        row.removeEventListener('scroll', measure);
        row.removeEventListener('wheel', wheel);
      });
    });
  }

  /** Which sides of the row hide chips. */
  protected measure(): void {
    const { scrollLeft, clientWidth, scrollWidth } = this.row().nativeElement;
    this.moreLeft.set(scrollLeft > 1);
    this.moreRight.set(scrollLeft + clientWidth < scrollWidth - 1);
  }

  /**
   * Scrolls the row with a trackpad or a mouse wheel, in either direction: a browser scrolls a row only sideways. At its
   * end, the row leaves the event to the browser.
   */
  private wheel(event: WheelEvent): void {
    if (event.ctrlKey) return; // a pinch, or a zoom
    const row = this.row().nativeElement;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const before = row.scrollLeft;
    row.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? delta * WHEEL_LINE_PX : delta;
    if (row.scrollLeft !== before) event.preventDefault();
  }

  /** Scrolls the row by most of its width. */
  protected scroll(direction: -1 | 1): void {
    const row = this.row().nativeElement;
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' });
  }
}

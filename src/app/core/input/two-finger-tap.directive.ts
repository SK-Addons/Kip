import { Directive, input, output } from '@angular/core';

/** Time (ms) between the second finger down and the last one up. */
const MAX_DURATION = 450;
/** How far (px) each finger can move. */
const MOVE_THRESHOLD = 24;

interface PointerStart {
  x: number;
  y: number;
}

/**
 * Detects a two-finger tap on the host element. The release that ends it does nothing else: its event is canceled.
 *
 * @example
 * <div twoFingerTap [twoFingerTapEnabled]="isLocked()" (twoFingerTap)="openHistory($event)"></div>
 */
@Directive({
  selector: '[twoFingerTap]',
  host: {
    '(pointerdown)': 'onPointerDown($event)',
    '(pointermove)': 'onPointerMove($event)',
    '(pointerup)': 'onPointerUp($event)',
    '(pointercancel)': 'onPointerCancel($event)'
  }
})
export class TwoFingerTapDirective {
  readonly twoFingerTapEnabled = input(true);
  /** Gives the pointer event that ended the tap. */
  readonly twoFingerTap = output<PointerEvent>();

  private readonly pointers = new Map<number, PointerStart>();
  private candidate = false;
  private moved = false;
  private startedAtMs = 0;

  public onPointerDown(event: PointerEvent): void {
    if (!this.twoFingerTapEnabled() || event.pointerType !== 'touch') {
      return;
    }

    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pointers.size === 2) {
      this.candidate = true;
      this.moved = false;
      this.startedAtMs = Date.now();
    } else if (this.pointers.size > 2) {
      this.resetTracking();
    }
  }

  public onPointerMove(event: PointerEvent): void {
    if (!this.candidate || event.pointerType !== 'touch') {
      return;
    }

    const start = this.pointers.get(event.pointerId);
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_THRESHOLD) {
      this.moved = true;
    }
  }

  public onPointerUp(event: PointerEvent): void {
    if (event.pointerType !== 'touch') {
      return;
    }

    this.pointers.delete(event.pointerId);
    if (!this.candidate || this.pointers.size > 0) {
      return;
    }

    const isTap = !this.moved && Date.now() - this.startedAtMs <= MAX_DURATION;
    this.resetTracking();
    if (!isTap) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.twoFingerTap.emit(event);
  }

  public onPointerCancel(event: PointerEvent): void {
    if (event.pointerType !== 'touch') {
      return;
    }

    this.pointers.delete(event.pointerId);
    if (this.pointers.size === 0) {
      this.resetTracking();
    }
  }

  private resetTracking(): void {
    this.pointers.clear();
    this.candidate = false;
    this.moved = false;
    this.startedAtMs = 0;
  }
}

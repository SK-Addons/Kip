import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DragHoldDirective, TOUCH_DRAG_DELAY_MS } from './drag-hold.directive';

@Component({
  template: '<div [kipDragHold]="enabled()"></div>',
  imports: [DragHoldDirective]
})
class HostComponent {
  public readonly enabled = signal(true);
}

describe('DragHoldDirective', () => {
  let vibrate: ReturnType<typeof vi.fn>;
  let host: HTMLElement;
  let enabled: ReturnType<typeof signal<boolean>>;

  // jsdom has no PointerEvent: a MouseEvent with a pointerType is handled the same way.
  const pointer = (type: string, pointerType = 'touch', x = 10, y = 10): void => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    host.dispatchEvent(event);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement.querySelector('div');
    enabled = fixture.componentInstance.enabled;
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('gives the hold to the styles of the item', () => {
    expect(host.style.getPropertyValue('--touch-drag-delay')).toBe(`${TOUCH_DRAG_DELAY_MS}ms`);
  });

  it('vibrates once a finger has held the item long enough to move it', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(TOUCH_DRAG_DELAY_MS - 1);
    expect(vibrate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('does not vibrate for a tap, a swipe or a mouse', () => {
    pointer('pointerdown');
    pointer('pointerup');
    pointer('pointerdown');
    pointer('pointermove', 'touch', 10, 40);
    pointer('pointerdown', 'mouse');
    vi.advanceTimersByTime(TOUCH_DRAG_DELAY_MS);

    expect(vibrate).not.toHaveBeenCalled();
  });

  it('keeps the hold through a small move of the finger', () => {
    pointer('pointerdown');
    pointer('pointermove', 'touch', 12, 12);
    vi.advanceTimersByTime(TOUCH_DRAG_DELAY_MS);

    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('does not vibrate while the item cannot be dragged', () => {
    enabled.set(false);
    TestBed.tick();
    pointer('pointerdown');
    vi.advanceTimersByTime(TOUCH_DRAG_DELAY_MS);

    expect(vibrate).not.toHaveBeenCalled();
  });
});

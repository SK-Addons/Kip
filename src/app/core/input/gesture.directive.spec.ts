import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DragStateService } from '../dashboard/drag-state.service';
import { GestureDirective, GesturePoint } from './gesture.directive';

@Component({
  selector: 'test-gesture-host',
  imports: [GestureDirective],
  template: `
    <div id="outer" kipGestures [mode]="outerMode()" [enableSwipes]="outerSwipes()" ignorePressIn=".ignored"
      (swipeleft)="log('outer swipeleft')" (swiperight)="log('outer swiperight')"
      (swipeup)="log('outer swipeup')" (swipedown)="log('outer swipedown')"
      (press)="log('outer press')" (doubletap)="log('outer doubletap')">
      <div id="inner" kipGestures [mode]="innerMode()" [scrollable]="innerScrollable()" [longPressMs]="400"
        (swipeleft)="log('swipeleft')" (swiperight)="log('swiperight')"
        (swipeup)="log('swipeup')" (swipedown)="log('swipedown')"
        (press)="log('press', $event)" (doubletap)="log('doubletap')">
        <div data-no-swipe><span id="control"></span></div>
      </div>
      <div class="ignored"></div>
    </div>
  `
})
class TestHostComponent {
  public readonly outerMode = signal<'all' | 'horizontal'>('horizontal');
  public readonly outerSwipes = signal(true);
  public readonly innerScrollable = signal(false);
  public readonly innerMode = signal<'all' | 'dashboard' | 'press'>('dashboard');
  public readonly calls: string[] = [];

  protected log(name: string, point?: GesturePoint): void {
    this.calls.push(point ? `${name} ${point.x},${point.y}` : name);
  }
}

type PointerType = 'touch' | 'pen' | 'mouse';

describe('GestureDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let inner: HTMLElement;
  let pointerType: PointerType;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    vi.advanceTimersByTime(1000);
    pointerType = 'touch';
    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    inner = fixture.nativeElement.querySelector('#inner');
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    vi.useRealTimers();
  });

  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const send = (target: EventTarget, type: string, x: number, y: number, init: PointerEventInit = {}) => {
    const event = new PointerEvent(type,
      { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true, pointerType, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const swipe = (target: EventTarget, dx: number, dy: number) => {
    send(target, 'pointerdown', 200, 200);
    send(target, 'pointermove', 200 + dx, 200 + dy);
    wait(100);
    send(target, 'pointerup', 200 + dx, 200 + dy);
  };
  const tap = (target: EventTarget, x = 20) => {
    send(target, 'pointerdown', x, 20);
    wait(50);
    send(target, 'pointerup', x, 20);
  };
  /** Lifts the finger: the browser sends no click when the returned event is canceled. */
  const releaseTouch = () => {
    const event = new Event('touchend', { bubbles: true, cancelable: true });
    inner.dispatchEvent(event);
    return event;
  };

  describe.each<PointerType>(['touch', 'pen', 'mouse'])('with %s', type => {
    beforeEach(() => { pointerType = type; });

    it.each([
      [-120, 0, 'outer swipeleft'], [120, 0, 'outer swiperight'], [0, -120, 'swipeup'], [0, 120, 'swipedown']
    ])('calls the listener of one host once for a swipe of %i,%i', (dx, dy, expected) => {
      swipe(inner, dx, dy);

      expect(host.calls).toEqual([expected]);
    });

    it('calls the listener once for a long press, with its place', () => {
      send(inner, 'pointerdown', 30, 40);
      wait(600);
      send(inner, 'pointerup', 30, 40);

      expect(host.calls).toEqual(['press 30,40']);
    });

    it('does not take a drag for a long press, also when the pointer leaves the host before it is seen moving', () => {
      send(inner, 'pointerdown', 30, 40);
      send(document.body, 'pointermove', 400, 40);
      wait(1000);
      send(document.body, 'pointerup', 400, 40);

      expect(host.calls).toEqual([]);
    });
  });

  it.each<PointerType>(['touch', 'pen'])('calls the listener once for a double tap with %s', type => {
    pointerType = type;
    tap(inner);
    wait(100);
    tap(inner);
    inner.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); // some browsers add one

    expect(host.calls).toEqual(['doubletap']);
  });

  it('calls the listener once for a double click', () => {
    pointerType = 'mouse';
    tap(inner);
    wait(100);
    tap(inner);
    inner.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    expect(host.calls).toEqual(['doubletap']);
  });

  it('takes no double tap from two taps that are far apart or too slow', () => {
    tap(inner, 20);
    tap(inner, 120);
    wait(1000);
    tap(inner, 120);

    expect(host.calls).toEqual([]);
  });

  it('does not take three taps for two double taps', () => {
    for (let i = 0; i < 3; i++) tap(inner);

    expect(host.calls).toEqual(['doubletap']);
  });

  it.each(['press', 'doubletap'])('cancels the browser click after a %s: it would close what the gesture opened', gesture => {
    if (gesture === 'press') {
      send(inner, 'pointerdown', 20, 20);
      wait(400);
    } else {
      tap(inner);
      tap(inner);
    }
    const contextMenu = new Event('contextmenu', { cancelable: true });
    document.dispatchEvent(contextMenu);

    expect(contextMenu.defaultPrevented).toBe(true);
    expect(releaseTouch().defaultPrevented).toBe(true);
    expect(releaseTouch().defaultPrevented).toBe(false);
  });

  it('lets the next tap click when the touchend never comes', () => {
    send(inner, 'pointerdown', 20, 20);
    wait(400);

    send(inner, 'pointerdown', 20, 20);

    expect(releaseTouch().defaultPrevented).toBe(false);
  });

  it('does not take the drag of a control with data-no-swipe for a swipe', () => {
    const control = inner.querySelector('#control')!;

    swipe(control, 150, 0);
    swipe(control, 0, 150);

    expect(host.calls).toEqual([]);
  });

  describe('on a button', () => {
    const clicked = vi.fn();
    let button: HTMLButtonElement;
    beforeEach(() => {
      clicked.mockClear();
      button = inner.appendChild(document.createElement('button'));
      button.addEventListener('click', clicked);
    });

    it.each<[PointerType, number, number]>([['touch', 0, 150], ['touch', 150, 0], ['mouse', 0, 150]])('takes a swipe (%s, %d, %d) for a swipe only, not for a click', (type, dx, dy) => {
      pointerType = type;
      swipe(button, dx, dy);
      button.click(); // as the browser may, when the release is on the button too
      expect(host.calls).toHaveLength(1);
      expect(clicked).not.toHaveBeenCalled();
    });

    it('leaves its click to a press that slides less than a swipe: a control of a widget must act', () => {
      swipe(button, 0, 24);
      button.click();
      expect(host.calls).toEqual([]);
      expect(clicked).toHaveBeenCalledOnce();
    });

    it('leaves a click that comes later without a press, as from the back button or a screen reader', () => {
      swipe(button, 0, 150);
      wait(300);
      button.click();
      expect(clicked).toHaveBeenCalledOnce();
    });

    it('leaves a tap its click, and the clicks that come after a swipe without one', () => {
      tap(button);
      button.click();
      expect(clicked).toHaveBeenCalledTimes(1);

      swipe(button, 0, 150);
      tap(button);
      button.click();
      expect(clicked).toHaveBeenCalledTimes(2);

      swipe(button, 0, 150);
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      button.click();
      expect(clicked).toHaveBeenCalledTimes(3);
    });
  });

  it('keeps the browser from scrolling from a host, unless the host is in a list that scrolls', () => {
    expect(inner.style.touchAction).toBe('none');

    host.innerScrollable.set(true);
    fixture.detectChanges();

    expect(inner.style.touchAction).toBe('pan-y');
  });

  it('leaves the swipes to the inner host while they are off', () => {
    host.outerSwipes.set(false);
    host.innerMode.set('all');
    fixture.detectChanges();

    swipe(inner, -150, 0);

    expect(host.calls).toEqual(['swipeleft']);
  });

  it('recognizes no swipe while they are off', () => {
    host.outerSwipes.set(false);
    fixture.detectChanges();

    swipe(inner, -150, 0);
    swipe(inner, 150, 0);

    expect(host.calls).toEqual([]);
  });

  it('gives a long press to the inner of two hosts', () => {
    host.outerMode.set('all');
    host.innerMode.set('press');
    fixture.detectChanges();

    send(inner, 'pointerdown', 30, 40);
    wait(1000);

    expect(host.calls).toEqual(['press 30,40']);
  });

  it('gives a double click to the inner of two hosts', () => {
    host.outerMode.set('all');
    fixture.detectChanges();

    inner.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    expect(host.calls).toEqual(['doubletap']);
  });

  it('takes no long press or double tap in the parts to ignore, but still a swipe', () => {
    host.outerMode.set('all');
    fixture.detectChanges();
    const ignored = fixture.nativeElement.querySelector('.ignored');

    send(ignored, 'pointerdown', 30, 40);
    wait(1000);
    send(ignored, 'pointerup', 30, 40);
    ignored.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(host.calls).toEqual([]);

    swipe(ignored, 0, 120);
    expect(host.calls).toEqual(['outer swipedown']);
  });

  it('recognizes nothing with two fingers, until both are lifted', () => {
    send(inner, 'pointerdown', 10, 10);
    send(inner, 'pointerdown', 60, 10, { pointerId: 2, isPrimary: false });
    wait(1000);
    send(inner, 'pointerup', 10, 200);
    send(inner, 'pointerup', 60, 200, { pointerId: 2, isPrimary: false });
    expect(host.calls).toEqual([]);

    swipe(inner, 0, 120);
    expect(host.calls).toEqual(['swipedown']);
  });

  it('ends a long press when a second finger lands outside the host', () => {
    send(inner, 'pointerdown', 10, 10);
    send(document.body, 'pointerdown', 600, 10, { pointerId: 2, isPrimary: false });
    wait(1000);

    expect(host.calls).toEqual([]);
  });

  it('ends a long press when the window loses the focus', () => {
    send(inner, 'pointerdown', 10, 10);
    window.dispatchEvent(new Event('blur'));
    wait(1000);

    expect(host.calls).toEqual([]);
  });

  it.each<[PointerType, number, boolean]>([
    ['mouse', 2, true], ['mouse', 3, false], ['pen', 2, true], ['pen', 3, false], ['touch', 16, true], ['touch', 17, false]
  ])('with %s, %i px of movement leaves a long press: %s', (type, moved, isPress) => {
    pointerType = type;

    send(inner, 'pointerdown', 10, 10);
    send(inner, 'pointermove', 10 + moved, 10);
    wait(1000);

    expect(host.calls).toEqual(isPress ? ['press 10,10'] : []);
  });

  it('keeps the direction a swipe started in', () => {
    send(inner, 'pointerdown', 200, 200);
    send(inner, 'pointermove', 200, 210);
    send(inner, 'pointermove', 280, 240);
    send(inner, 'pointerup', 280, 240);

    expect(host.calls).toEqual(['swipedown']);
  });

  it('recognizes nothing while something is dragged', () => {
    const { isDragging } = TestBed.inject(DragStateService);

    send(inner, 'pointerdown', 10, 10);
    isDragging.set(true);
    wait(1000);
    send(inner, 'pointerup', 10, 10);
    swipe(inner, 120, 0);
    swipe(inner, 0, 120);

    expect(host.calls).toEqual([]);
  });

  it('ignores the other mouse buttons', () => {
    pointerType = 'mouse';

    send(inner, 'pointerdown', 10, 10, { button: 2 });
    wait(1000);

    expect(host.calls).toEqual([]);
  });

  it('keeps a swipe that the browser ends, from where the pointer was last seen', () => {
    send(inner, 'pointerdown', 200, 200);
    send(inner, 'pointermove', 200, 320);
    send(inner, 'pointercancel', 0, 0);

    expect(host.calls).toEqual(['swipedown']);
  });

  it('stops with its host', () => {
    send(inner, 'pointerdown', 200, 200);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fixture.destroy();
    wait(1000);
    send(document.body, 'pointerup', 200, 320);

    expect(host.calls).toEqual([]);
    expect(warn).not.toHaveBeenCalled(); // Angular warns about an output of a destroyed host
    warn.mockRestore();
  });
});

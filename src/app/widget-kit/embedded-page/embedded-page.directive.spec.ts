import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardService } from '../../core/services/dashboard.service';
import { ShortcutsService } from '../../core/services/shortcuts.service';
import { SidebarsService } from '../../core/services/sidebars.service';
import { EmbeddedPageDirective } from './embedded-page.directive';

@Component({
  selector: 'test-embedded-page-host',
  imports: [EmbeddedPageDirective],
  template: `<iframe kipEmbeddedPage [swipes]="swipes()"></iframe>`
})
class TestHostComponent {
  public readonly swipes = signal(true);
  public readonly directive = viewChild.required(EmbeddedPageDirective);
}

const WIDTH = 800;
const HEIGHT = 600;

describe('EmbeddedPageDirective', () => {
  const actions = {
    toggleActions: vi.fn(),
    toggleNotifications: vi.fn(),
    navigateToPreviousDashboard: vi.fn(),
    navigateToNextDashboard: vi.fn()
  };
  const handle = vi.fn<(event: KeyboardEvent) => boolean>();
  let fixture: ComponentFixture<TestHostComponent>;
  let iframe: HTMLIFrameElement;
  let page: Window;
  let body: HTMLElement;
  const asked = () => Object.entries(actions).flatMap(([name, action]) => action.mock.calls.map(() => name));

  beforeEach(() => {
    vi.clearAllMocks();
    handle.mockReturnValue(false);
    const { toggleActions, toggleNotifications, ...dashboard } = actions;
    TestBed.configureTestingModule({
      providers: [
        { provide: SidebarsService, useValue: { toggleActions, toggleNotifications } },
        { provide: DashboardService, useValue: dashboard },
        { provide: ShortcutsService, useValue: { handle } }
      ]
    });
    fixture = TestBed.createComponent(TestHostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    iframe = fixture.nativeElement.querySelector('iframe');
    page = iframe.contentWindow!;
    body = iframe.contentDocument!.body;
    Object.defineProperties(page, {
      innerWidth: { configurable: true, value: WIDTH }, innerHeight: { configurable: true, value: HEIGHT }
    });
    load();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture.nativeElement.remove();
  });

  const load = () => iframe.dispatchEvent(new Event('load'));
  const send = (type: string, x: number, y: number, at: number, init: PointerEventInit = {}, target: EventTarget = body) => {
    const event = new PointerEvent(type,
      { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true, pointerType: 'touch', ...init });
    Object.defineProperty(event, 'timeStamp', { value: at });
    target.dispatchEvent(event);
  };
  const drag = ([x, y]: number[], [dx, dy]: number[], duration: number, target?: EventTarget) => {
    send('pointerdown', x, y, 1000, {}, target);
    send('pointerup', x + dx, y + dy, 1000 + duration, {}, target);
  };
  const moveFinger = (x: number, y: number) => {
    const event = Object.assign(new Event('touchmove', { bubbles: true, cancelable: true }), { touches: [{ clientX: x, clientY: y }] });
    body.dispatchEvent(event);
    return event;
  };

  describe('swipes', () => {
    it.each([
      ['right', [10, 300], [60, 10], 'toggleNotifications'],
      ['left', [790, 300], [-60, 10], 'toggleActions'],
      ['bottom', [400, 590], [10, -60], 'navigateToPreviousDashboard'],
      ['top', [400, 10], [10, 60], 'navigateToNextDashboard'],
      ['up, along the right edge', [790, 300], [-5, -60], 'navigateToPreviousDashboard'],
      ['down, along the left edge', [10, 300], [5, 60], 'navigateToNextDashboard'],
      ['left, along the top edge', [400, 10], [-60, 5], 'toggleActions']
    ])('is short from an edge, in any direction (%s)', (_, start, move, action) => {
      drag(start, move, 500);
      expect(asked()).toEqual([action]);
    });

    it.each([
      ['a tap at an edge', [10, 300], [2, 2], 80],
      ['a quick drag in the middle', [400, 300], [200, 0], 120],
      ['a quick drag in the middle, towards an edge', [100, 300], [-90, 0], 120],
      ['a short movement from an edge', [10, 300], [20, 0], 50],
      ['a slow movement from an edge', [10, 300], [300, 0], 900]
    ])('leaves %s to the page', (_, start, move, duration) => {
      drag(start, move, duration);
      expect(asked()).toEqual([]);
    });

    it.each([
      ['touch', 30, 600],
      ['pen', 20, 500],
      ['mouse', 15, 400]
    ])('has the limits of the swipes everywhere in KIP (%s)', (pointerType, distance, duration) => {
      const swipe = (dx: number, after: number) => {
        send('pointerdown', 10, 300, 1000, { pointerType });
        send('pointerup', 10 + dx, 300, 1000 + after, { pointerType });
      };
      swipe(distance - 1, duration);
      swipe(distance, duration + 1);
      expect(asked()).toEqual([]);
      swipe(distance, duration);
      expect(asked()).toEqual(['toggleNotifications']);
    });

    it('leaves two fingers to the page', () => {
      send('pointerdown', 10, 300, 1000);
      send('pointerdown', 500, 300, 1010, { pointerId: 2, isPrimary: false });
      send('pointerup', 110, 300, 1120);
      expect(asked()).toEqual([]);
    });

    it('leaves the movement to the page when the browser scrolls with it', () => {
      send('pointerdown', 400, 10, 1000);
      send('pointercancel', 400, 30, 1020);
      send('pointerup', 400, 110, 1120);
      expect(asked()).toEqual([]);
    });

    it('leaves a drag in a field to the page', () => {
      drag([10, 300], [100, 0], 120, body.appendChild(body.ownerDocument.createElement('input')));
      expect(asked()).toEqual([]);
    });

    it('works when the page stops the events', () => {
      body.addEventListener('pointerdown', event => event.stopPropagation());
      drag([10, 300], [100, 0], 120);
      expect(asked()).toEqual(['toggleNotifications']);
    });

    describe('keeps the browser from taking the finger', () => {
      const isKept = (start: number[], move: number[]) => {
        send('pointerdown', start[0], start[1], 1000);
        return moveFinger(start[0] + move[0], start[1] + move[1]).defaultPrevented;
      };

      it('when it starts at an edge', () => {
        expect(isKept([10, 300], [20, 0])).toBe(true);
        expect(isKept([10, 300], [0, 20])).toBe(true);
        expect(isKept([400, 590], [0, -20])).toBe(true);
      });

      it('but not in the middle, or before the direction is known', () => {
        expect(isKept([400, 300], [20, 0])).toBe(false);
        expect(isKept([10, 300], [3, 0])).toBe(false);
      });

      it('nor with two fingers', () => {
        send('pointerdown', 10, 300, 1000);
        send('pointerdown', 500, 300, 1010, { pointerId: 2, isPrimary: false });
        expect(moveFinger(60, 300).defaultPrevented).toBe(false);
      });
    });

    it('can be turned off, without the keys', () => {
      fixture.componentInstance.swipes.set(false);
      fixture.detectChanges();

      drag([10, 300], [60, 0], 100);
      body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));

      expect(asked()).toEqual([]);
      expect(handle).toHaveBeenCalledTimes(1);
    });
  });

  it.each([[true, 0], [false, 1]])('gives the keys to KIP first, and to the page if KIP leaves them (taken: %s)', (isTaken, forPage) => {
    handle.mockReturnValue(isTaken);
    const onPageKey = vi.fn();
    body.addEventListener('keydown', onPageKey);
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });

    body.dispatchEvent(event);

    expect(handle).toHaveBeenCalledExactlyOnceWith(event);
    expect(onPageKey).toHaveBeenCalledTimes(forPage);
    expect(event.defaultPrevented).toBe(isTaken);
  });

  it('keeps the browser\'s own swipes from acting over the page', () => {
    const touch = (x: number, y: number) => Object.assign(new Event('touchmove', { bubbles: true, cancelable: true }),
      { touches: [{ clientX: x, clientY: y }] });
    body.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true, cancelable: true }), { touches: [{ clientX: 5, clientY: 300 }] }));
    const move = touch(60, 300);
    body.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
  });

  it('asks once after the page is loaded again', () => {
    load();
    drag([10, 300], [100, 0], 120);
    expect(asked()).toEqual(['toggleNotifications']);
  });

  it('stops with the widget', () => {
    fixture.destroy();
    drag([10, 300], [100, 0], 120);
    body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    expect(asked()).toEqual([]);
    expect(handle).not.toHaveBeenCalled();
  });

  it('tells when the page is out of reach, without its full address', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { directive } = fixture.componentInstance;
    expect(directive().isOutOfReach()).toBe(false);

    Object.defineProperty(iframe, 'src', { configurable: true, value: 'http://other.local:8080/app/?token=secret' });
    Object.defineProperty(iframe, 'contentDocument', { configurable: true, value: null });
    load();

    expect(directive().isOutOfReach()).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('http://other.local:8080');
    expect(warn.mock.calls[0][0]).not.toContain('secret');
  });
});

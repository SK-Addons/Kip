import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { blockBrowserSwipes } from './browser-swipes.util';

/** The browser's own swipes: back and forward in its history from the sides, and reload from the top. */
describe('blockBrowserSwipes', () => {
  let unblock: () => void;
  let target: HTMLElement;

  const send = (type: string, points: [number, number][]) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: points.map(([clientX, clientY]) => ({ clientX, clientY })) });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const isSwipeBlocked = (from: [number, number], to: [number, number]) => {
    send('touchstart', [from]);
    const isBlocked = send('touchmove', [to]);
    send('touchend', []);
    return isBlocked;
  };

  beforeEach(() => {
    target = document.body.appendChild(document.createElement('div'));
    unblock = blockBrowserSwipes();
  });

  afterEach(() => {
    unblock();
    target.remove();
  });

  it('blocks a swipe from the sides and from the top', () => {
    expect(isSwipeBlocked([5, 300], [60, 300])).toBe(true);
    expect(isSwipeBlocked([window.innerWidth - 5, 300], [window.innerWidth - 60, 300])).toBe(true);
    expect(isSwipeBlocked([300, 10], [300, 60])).toBe(true);
  });

  it('leaves the other touches alone', () => {
    expect(isSwipeBlocked([300, 300], [400, 300])).toBe(false);
    expect(isSwipeBlocked([300, 300], [300, 400])).toBe(false);
    expect(isSwipeBlocked([5, 300], [10, 300])).toBe(false);
    expect(isSwipeBlocked([5, 300], [20, 340])).toBe(false);
  });

  it('leaves two fingers alone, also when one of them lifts', () => {
    send('touchstart', [[5, 300]]);
    expect(send('touchmove', [[60, 300], [200, 300]])).toBe(false);
    send('touchend', [[60, 300]]);
    expect(send('touchmove', [[90, 300]])).toBe(false);
  });

  it('also sees a touch whose start a container keeps for itself', () => {
    target.addEventListener('touchstart', event => event.stopPropagation());
    expect(isSwipeBlocked([5, 300], [60, 300])).toBe(true);
  });

  describe('in Safari, which goes back or forward from the touch on', () => {
    const isTouchRefused = (x: number) => {
      const isRefused = send('touchstart', [[x, 300]]);
      send('touchend', []);
      return isRefused;
    };

    beforeEach(() => {
      unblock();
      Object.defineProperty(window, 'GestureEvent', { configurable: true, value: class {} });
      unblock = blockBrowserSwipes();
    });

    afterEach(() => {
      Reflect.deleteProperty(window, 'GestureEvent');
    });

    it('refuses a touch very near a side of the screen', () => {
      expect(isTouchRefused(5)).toBe(true);
      expect(isTouchRefused(window.innerWidth - 5)).toBe(true);
      expect(isTouchRefused(25)).toBe(false);
    });

    it('measures from the side of the screen, not of a page in an iframe', () => {
      unblock();
      const frame = document.createElement('iframe');
      frame.getBoundingClientRect = () => DOMRect.fromRect({ x: 300, y: 100, width: 200, height: 200 });
      unblock = blockBrowserSwipes(window, frame);
      expect(isTouchRefused(5)).toBe(false);
      expect(isTouchRefused(window.innerWidth - 305)).toBe(true);
    });
  });

  it('refuses no touch in the other browsers', () => {
    expect(send('touchstart', [[5, 300]])).toBe(false);
  });

  it('stops when asked to', () => {
    unblock();
    expect(isSwipeBlocked([5, 300], [60, 300])).toBe(false);
  });
});

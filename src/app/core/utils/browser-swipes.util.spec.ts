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

  it('stops when asked to', () => {
    unblock();
    expect(isSwipeBlocked([5, 300], [60, 300])).toBe(false);
  });
});

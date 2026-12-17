import { beforeEach, describe, expect, it } from 'vitest';
import { createSwipeGuard, SwipeGuard } from './pointer-swipe-guard.util';

/** What every button and switch of the widgets relies on: a tap operates it, a swipe does not. */
describe('createSwipeGuard', () => {
  let guard: SwipeGuard;
  const at = (clientX: number, clientY = 0) => new PointerEvent('pointer', { pointerId: 1, clientX, clientY });

  beforeEach(() => guard = createSwipeGuard({ threshold: 30 }));

  it('takes a press for a tap, also when the finger moves a little', () => {
    guard.onPointerDown(at(100));
    guard.onPointerMove(at(120, 20));

    expect(guard.onPointerUp(at(120, 20))).toBe(true);
  });

  it.each([['horizontal', at(140)], ['vertical', at(100, 40)]])('takes a %s move for a swipe, also when the finger comes back', (_, away) => {
    guard.onPointerDown(at(100));
    guard.onPointerMove(away);
    guard.onPointerMove(at(100));

    expect(guard.onPointerUp(at(100))).toBe(false);
  });

  it('is no tap when the press started elsewhere, or was cancelled', () => {
    expect(guard.onPointerUp(at(100))).toBe(false);

    guard.onPointerDown(at(100));
    guard.onPointerCancel(at(100));
    expect(guard.onPointerUp(at(100))).toBe(false);
  });

  it('sees a tap after a swipe', () => {
    guard.onPointerDown(at(100));
    guard.onPointerMove(at(200));
    guard.onPointerUp(at(200));

    guard.onPointerDown(at(100));
    expect(guard.onPointerUp(at(100))).toBe(true);
  });
});

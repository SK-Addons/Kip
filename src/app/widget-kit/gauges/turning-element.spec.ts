import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurningElement } from './turning-element';

describe('TurningElement', () => {
  let element: Element;
  let marker: TurningElement;
  const drawn = () => element.getAttribute('transform');

  beforeEach(() => {
    // The browser draws no frame: a moving element stays where it is.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    element = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    marker = new TurningElement(() => element, [500, 400], 900);
  });
  afterEach(() => vi.restoreAllMocks());

  it('draws its first angle at once, in whole degrees from 0 to 359', () => {
    expect(marker.isPlaced).toBe(false);
    marker.turnTo(-10.4);
    expect(drawn()).toBe('rotate(350 500 400)');
    expect(marker.isPlaced).toBe(true);
  });

  it('moves to the next angle, not at once', () => {
    marker.turnTo(10);
    marker.turnTo(90);
    expect(drawn()).toBe('rotate(10 500 400)');
  });

  it.each([null, Number.NaN])('stops without an angle (%s), and draws the next one at once', none => {
    marker.turnTo(10);
    marker.turnTo(none);
    expect(drawn()).toBe('rotate(10 500 400)');
    expect(marker.isPlaced).toBe(false);
    marker.turnTo(90);
    expect(drawn()).toBe('rotate(90 500 400)');
  });

  it('goes back upright at once', () => {
    marker.turnTo(10);
    marker.reset();
    expect(drawn()).toBe('rotate(0 500 400)');
    expect(marker.isPlaced).toBe(false);
  });
});

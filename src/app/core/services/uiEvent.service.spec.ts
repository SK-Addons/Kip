import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uiEventService } from './uiEvent.service';

/**
 * Detects whether the app is running inside an iframe (e.g. Signal K app-dock, Freeboard).
 * When embedded, the host manages fullscreen, so KIP must defer to it (#1062).
 * Accessing `top` across origins throws a SecurityError, which itself means we are embedded.
 */
function isEmbeddedInIframe(win: { self: unknown; top: unknown } = window): boolean {
  try {
    return win.self !== win.top;
  } catch {
    // Reading window.top across origins throws a SecurityError -> we are embedded.
    return true;
  }
}

describe('GestureService', () => {
  let service: uiEventService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(uiEventService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('gesture listeners', () => {
    const noop = () => undefined;
    let target: HTMLElement;

    beforeEach(() => {
      target = document.body.appendChild(document.createElement('div'));
      target.addEventListener('touchstart', event => event.stopPropagation());
    });

    afterEach(() => target.remove());

    it('receive a touchstart that a widget stops, until they are removed', () => {
      const onGesture = vi.spyOn(service, 'preventBrowserHistorySwipeGestures').mockImplementation(noop);
      const touch = () => target.dispatchEvent(new Event('touchstart', { bubbles: true }));

      service.addGestureListeners(noop, noop);
      touch();
      expect(onGesture).toHaveBeenCalledTimes(1);

      service.removeGestureListeners(noop, noop);
      touch();
      expect(onGesture).toHaveBeenCalledTimes(1);
    });

    it('are removed with the service', () => {
      const onGesture = vi.spyOn(service, 'preventBrowserHistorySwipeGestures').mockImplementation(noop);
      service.addGestureListeners(noop, noop);

      service.ngOnDestroy();
      target.dispatchEvent(new Event('touchstart', { bubbles: true }));

      expect(onGesture).not.toHaveBeenCalled();
    });
  });
});

describe('isEmbeddedInIframe (#1062)', () => {
  it('returns false at the top level (self === top)', () => {
    const win = {} as { self: unknown; top: unknown };
    win.self = win;
    win.top = win;
    expect(isEmbeddedInIframe(win)).toBe(false);
  });

  it('returns true inside an iframe (self !== top)', () => {
    const top = { name: 'host' };
    const win = { self: null as unknown, top };
    win.self = win;
    expect(isEmbeddedInIframe(win)).toBe(true);
  });

  it('returns true when reading top throws (cross-origin host)', () => {
    const win = {
      get self() { return win; },
      get top(): unknown { throw new Error('SecurityError: cross-origin'); }
    };
    expect(isEmbeddedInIframe(win)).toBe(true);
  });
});

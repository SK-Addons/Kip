import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputInUseService } from './input-in-use.service';

describe('InputInUseService', () => {
  afterEach(() => vi.restoreAllMocks());
  const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key }));
  const click = () => document.dispatchEvent(new MouseEvent('mousedown', { buttons: 1, detail: 1, screenX: 5 }));
  const touch = () => document.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{ identifier: 0, radiusX: 9, radiusY: 9 }] }));

  it('follows what the user acts with', () => {
    const input = TestBed.inject(InputInUseService);
    click();
    expect([input.isTouch(), input.isKeyboard()]).toEqual([false, false]);
    press('Tab');
    expect([input.isTouch(), input.isKeyboard()]).toEqual([false, true]);
    touch();
    expect([input.isTouch(), input.isKeyboard()]).toEqual([true, false]);
  });

  it.each([true, false])('follows the screen before the user does anything (one to touch: %s)', matches => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches } as MediaQueryList);
    expect(TestBed.inject(InputInUseService).isTouch()).toBe(matches);
  });
});

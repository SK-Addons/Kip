import { afterEach, describe, expect, it, vi } from 'vitest';
import { vibrate } from './vibration.util';

describe('vibrate', () => {
  const stub = (vibration: unknown, hasBeenActive?: boolean): void => {
    Object.defineProperty(navigator, 'vibrate', { value: vibration, configurable: true });
    Object.defineProperty(navigator, 'userActivation', { value: hasBeenActive === undefined ? undefined : { hasBeenActive }, configurable: true });
  };

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'vibrate');
    Reflect.deleteProperty(navigator, 'userActivation');
  });

  it('vibrates where the browser can, once the user has touched the page', () => {
    const vibration = vi.fn();
    stub(vibration, true);
    vibrate(15);

    expect(vibration).toHaveBeenCalledWith(15);
  });

  it('does nothing before the first touch, or where the browser cannot vibrate', () => {
    const vibration = vi.fn();
    stub(vibration, false);
    vibrate(15);
    stub(undefined);

    expect(() => vibrate(15)).not.toThrow();
    expect(vibration).not.toHaveBeenCalled();
  });
});

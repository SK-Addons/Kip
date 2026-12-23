import { describe, expect, it } from 'vitest';
import { firstStartPrompt } from './first-start-prompt';

describe('firstStartPrompt', () => {
  it('C2/C6 asks nothing when the browser has no dashboards: KIP starts from the template, else blank', () => {
    expect(firstStartPrompt({ browserConfig: false, device: false })).toBeNull();
    expect(firstStartPrompt({ browserConfig: false, device: true })).toBeNull();
  });

  it('C2 offers a user to keep the dashboards of this browser, or start fresh', () => {
    const question = firstStartPrompt({ browserConfig: true, device: false });
    expect(question?.primaryLabel).toBe('Keep these dashboards');
    expect(question?.secondaryLabel).toBe('Start fresh');
    expect(question?.message[0]).toMatch(/^Your account has no KIP dashboards/);
  });

  it('C6 says "this device" to a device', () => {
    expect(firstStartPrompt({ browserConfig: true, device: true })?.message[0]).toMatch(/^This device has no KIP dashboards/);
  });
});

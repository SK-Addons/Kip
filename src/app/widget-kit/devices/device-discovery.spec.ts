import { describe, expect, it } from 'vitest';
import { isDeviceShown } from './device-discovery';

describe('isDeviceShown', () => {
  it('shows every device when the selection is empty', () => {
    expect(isDeviceShown([], 'port')).toBe(true);
  });

  it('shows only the selected devices otherwise', () => {
    expect(isDeviceShown(['port'], 'port')).toBe(true);
    expect(isDeviceShown(['port'], 'starboard')).toBe(false);
  });
});

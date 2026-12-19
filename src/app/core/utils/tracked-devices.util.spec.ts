import { describe, expect, it } from 'vitest';
import { deviceIdOf, normalizeDeviceSelections, normalizeMemberIds, normalizeTrackedDevices, trackedDeviceIds } from './tracked-devices.util';

describe('tracked devices', () => {
  it('reads the id of a device id or a KIP 4.8 id||source key', () => {
    expect(deviceIdOf('mppt1')).toBe('mppt1');
    expect(deviceIdOf(' mppt1||n2k.42 ')).toBe('mppt1');
    expect(deviceIdOf('')).toBeNull();
    expect(deviceIdOf(3)).toBeNull();
  });

  it('reduces KIP 4.8 per-source entries to one entry per device id, sorted', () => {
    expect(normalizeTrackedDevices([
      { id: 'mppt2', source: 'default', key: 'mppt2||default' },
      { id: 'mppt1', source: 'Renogy Rover', key: 'mppt1||Renogy Rover' },
      { id: 'mppt1', source: 'default', key: 'mppt1||default' },
    ])).toEqual([{ id: 'mppt1' }, { id: 'mppt2' }]);
  });

  it('reads plain ids and current entries, and drops what has no id', () => {
    expect(normalizeTrackedDevices(['house', { id: 'start' }, { source: 'x' }, null])).toEqual([{ id: 'house' }, { id: 'start' }]);
    expect(normalizeTrackedDevices(undefined)).toEqual([]);
  });

  it('reduces group members saved as KIP 4.8 keys to device ids, keeping their order', () => {
    expect(normalizeMemberIds(['mppt2||default', 'mppt1||a', 'mppt1||b', 'house'])).toEqual(['mppt2', 'mppt1', 'house']);
  });

  it('gives the selected ids, sorted', () => {
    expect(trackedDeviceIds([{ id: 'b' }, { id: 'a', source: 'x', key: 'a||x' }, 'a'])).toEqual(['a', 'b']);
  });

  it('puts every device family of a config in the current form, and leaves the rest', () => {
    const config = {
      displayName: 'Power',
      charger: {
        trackedDevices: [{ id: 'c1', source: 'a', key: 'c1||a' }, { id: 'c1', source: 'b', key: 'c1||b' }],
        groups: [{ id: 'g', memberIds: ['c1||a', 'c1||b'] }]
      },
      tank: { trackedDevices: [{ id: 'fuel.0' }] },
      paths: { devices: { path: 'self.electrical.chargers.*' } }
    };
    normalizeDeviceSelections(config);
    expect(config).toEqual({
      displayName: 'Power',
      charger: { trackedDevices: [{ id: 'c1' }], groups: [{ id: 'g', memberIds: ['c1'] }] },
      tank: { trackedDevices: [{ id: 'fuel.0' }] },
      paths: { devices: { path: 'self.electrical.chargers.*' } }
    });
  });
});

import { describe, expect, it } from 'vitest';
import { States } from '../interfaces/signalk-interfaces';
import { unitColorVar, zoneColorVar } from './theme-colors.util';

describe('unitColorVar', () => {
  it('points to the dim shade of a palette colour, null for anything else', () => {
    expect(unitColorVar('blue')).toBe('var(--kip-blue-dim-color)');
    expect(unitColorVar('#3298ff')).toBeNull();
    expect(unitColorVar(undefined)).toBeNull();
  });
});

describe('zoneColorVar', () => {
  it('has a colour for the states that need attention only: normal and nominal have none', () => {
    expect([States.Alert, States.Warn, States.Alarm, States.Emergency].map(zoneColorVar)).toEqual(
      ['alert', 'warn', 'alarm', 'emergency'].map(state => `var(--kip-zone-${state}-color)`));
    expect([States.Normal, States.Nominal, null, undefined].map(zoneColorVar)).toEqual([null, null, null, null]);
  });
});

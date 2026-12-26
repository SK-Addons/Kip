import { describe, expect, it } from 'vitest';
import { takesFullRow } from './option-kinds';

describe('takesFullRow', () => {
  it('gives the whole row to a colour, devices and a widget\'s own control', () => {
    expect(takesFullRow({ kind: 'color', key: 'bgColor', label: 'Background Color' })).toBe(true);
    expect(takesFullRow({ kind: 'devices', key: 'memberIds', label: 'Members', root: 'electrical.batteries', noun: { one: 'battery', many: 'batteries' } })).toBe(true);
    expect(takesFullRow({ kind: 'own', key: 'autopilot', load: () => Promise.reject(new Error('not loaded')) })).toBe(true);
  });

  it('gives one column to the other kinds, unless the option is wide', () => {
    expect(takesFullRow({ kind: 'toggle', key: 'showMin', label: 'Show Min' })).toBe(false);
    expect(takesFullRow({ kind: 'select', key: 'layout', label: 'Layout', choices: [], wide: true })).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { unitColorVar } from './theme-colors.util';

describe('unitColorVar', () => {
  it('points to the dim shade of a palette colour, null for anything else', () => {
    expect(unitColorVar('blue')).toBe('var(--kip-blue-dim-color)');
    expect(unitColorVar('#3298ff')).toBeNull();
    expect(unitColorVar(undefined)).toBeNull();
  });
});

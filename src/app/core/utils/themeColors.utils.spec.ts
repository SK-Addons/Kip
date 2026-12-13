import { describe, expect, it } from 'vitest';
import type { ITheme } from '../services/app-service';
import { dimColor } from './themeColors.utils';

const theme = {
  contrast: '#ffffff', contrastDim: '#ffffffb6',
  blue: '#3298ff', blueDim: '#359affc6',
  yellow: '#ffdf00', yellowDim: '#ffdf00b6',
} as unknown as ITheme;

describe('dimColor', () => {
  it('uses the theme dim shade for a palette colour', () => {
    expect(dimColor('#3298ff', theme)).toBe('#359affc6');
    expect(dimColor('#FFFFFF', theme)).toBe('#ffffffb6');
  });

  it('fades any other colour to the dim shades\' opacity', () => {
    expect(dimColor('#dd0000', theme)).toBe('color-mix(in srgb, #dd0000 71%, transparent)');
    expect(dimColor('rgb(1,2,3)', null)).toBe('color-mix(in srgb, rgb(1,2,3) 71%, transparent)');
  });
});

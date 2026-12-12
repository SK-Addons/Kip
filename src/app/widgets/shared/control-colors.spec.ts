import { describe, expect, it } from 'vitest';
import type { ITheme } from '../../core/services/app-service';
import { controlColors } from './control-colors';

const theme = { contrast: '#fff', contrastDim: '#bbb', contrastDimmer: '#555', blue: '#29f', blueDim: '#16a', blueDimmer: '#035' } as unknown as ITheme;

describe('controlColors', () => {
  it('uses the KIP palette colour and its dim shade', () => {
    expect(controlColors('blue', theme)).toEqual({ color: '#29f', dim: '#16a', onColor: 'var(--kip-contrast-color)' });
  });

  it('puts the card colour on the contrast colour, as KIP does', () => {
    expect(controlColors(undefined, theme)).toEqual({ color: '#fff', dim: '#bbb', onColor: 'var(--kip-widget-card-background-color)' });
  });
});

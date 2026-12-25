import { describe, expect, it } from 'vitest';
import { widgetSize } from './widget-definition';

describe('widgetSize', () => {
  it('gives the standard size to a widget that gives none', () => {
    expect(widgetSize({})).toEqual({ minWidth: 2, minHeight: 3, defaultWidth: 4, defaultHeight: 6 });
  });

  it('keeps the sizes a widget gives', () => {
    expect(widgetSize({ minWidth: 1, minHeight: 2, defaultWidth: 6, defaultHeight: 8 }))
      .toEqual({ minWidth: 1, minHeight: 2, defaultWidth: 6, defaultHeight: 8 });
  });

  it('adds a widget at its smallest size when the standard one is under it', () => {
    expect(widgetSize({ minWidth: 6, minHeight: 8 })).toEqual({ minWidth: 6, minHeight: 8, defaultWidth: 6, defaultHeight: 8 });
  });
});

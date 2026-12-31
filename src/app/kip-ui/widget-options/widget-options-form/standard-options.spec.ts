import { describe, expect, it } from 'vitest';
import type { WidgetOptions } from '../../../core/widget/widget-options';
import { standardOptions } from './standard-options';

describe('standardOptions', () => {
  const defaults = { color: 'contrast', ignoreZones: false };
  const wideKeys = (options: WidgetOptions) =>
    standardOptions(defaults, options).filter(option => 'wide' in option && option.wide).map(option => option.key);

  it('gives Ignore Zones a whole row only above options that the widget adds to Appearance', () => {
    expect(wideKeys([])).toEqual([]);
    expect(wideKeys([{ kind: 'group', section: 'layout', options: [] }])).toEqual([]);
    expect(wideKeys([{ kind: 'group', section: 'appearance', options: [] }])).toEqual(['ignoreZones']);
  });
});

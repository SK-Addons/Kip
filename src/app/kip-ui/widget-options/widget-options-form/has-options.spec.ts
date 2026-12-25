import { describe, expect, it } from 'vitest';
import { hasOptions } from './has-options';

describe('hasOptions', () => {
  it('finds something to set: an option, a standard option or a path the user sets', () => {
    expect(hasOptions({ DEFAULT_CONFIG: { showMin: false }, OPTIONS: [{ kind: 'toggle', key: 'showMin', label: 'Show Min' }] })).toBe(true);
    expect(hasOptions({ DEFAULT_CONFIG: { color: 'contrast' } })).toBe(true);
    expect(hasOptions({ DEFAULT_CONFIG: {}, PATHS: { speed: { description: 'Speed', pathType: 'number' } } })).toBe(true);
  });

  it('finds nothing in fixed paths and the own vessel filter alone', () => {
    expect(hasOptions({
      DEFAULT_CONFIG: { filterSelfPaths: true },
      PATHS: { devices: { description: 'Engines', pathType: null, path: 'self.propulsion.*', source: 'default', sampleTime: 500 } }
    })).toBe(false);
  });
});

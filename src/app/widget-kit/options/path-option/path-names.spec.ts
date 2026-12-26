import { describe, expect, it } from 'vitest';
import { pathNames } from './path-names';

describe('pathNames', () => {
  it('names a path by its last part, with a capital', () => {
    expect(pathNames(['self.navigation.position.longitude', 'self.navigation.position.latitude'])).toEqual(['Longitude', 'Latitude']);
  });

  it('adds the parts before it, as written, until each name is its own', () => {
    expect(pathNames([
      'self.electrical.batteries.house.voltage',
      'self.electrical.batteries.start.voltage',
      'self.environment.depth.belowKeel'
    ])).toEqual(['house.voltage', 'start.voltage', 'BelowKeel']);
  });

  it('goes back as far as two paths differ', () => {
    expect(pathNames(['self.a.x.speed', 'self.b.x.speed'])).toEqual(['a.x.speed', 'b.x.speed']);
  });

  it('gives the whole path when two are the same', () => {
    expect(pathNames(['self.a.speed', 'self.a.speed'])).toEqual(['self.a.speed', 'self.a.speed']);
  });
});

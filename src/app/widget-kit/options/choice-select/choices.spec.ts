import { describe, expect, it } from 'vitest';
import { UNIT_GROUPS } from '../../../core/data/unit-list';
import { unitChoices } from './choices';

const speed = UNIT_GROUPS.filter(({ group }) => group === 'Speed');

describe('unitChoices', () => {
  it('puts the short name of a unit over what it means, and its symbol when it is not its name', () => {
    expect(unitChoices(speed, 'knots')[0].choices.slice(0, 2)).toEqual([
      { value: 'knots', name: 'Knots', what: 'Nautical miles per hour · kn' }, { value: 'kph', name: 'kph', what: 'Kilometers per hour' }
    ]);
  });

  it('keeps the unit in use when it is not one of them', () => {
    expect(unitChoices(speed, 'W').map(({ label, choices }) => [label, choices.length])).toEqual([['Speed', 4], ['In use', 1]]);
    expect(unitChoices(speed, 'not a unit')).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import { type ISkZone, States } from '../../core/interfaces/signalk-interfaces';
import { zonesOnScale } from './zones-highlight.util';

describe('zonesOnScale', () => {
  it('gives the zones in the order of the scale, open ones reaching its ends', () => {
    expect(zonesOnScale([{ state: States.Alarm, lower: 14 }, { state: States.Warn, upper: 11 }], 10, 15)).toEqual([
      { from: 10, to: 11, state: States.Warn },
      { from: 14, to: 15, state: States.Alarm }
    ]);
  });

  it('takes a null bound as a missing one', () => {
    const zone = { state: States.Alarm, lower: 14, upper: null } as unknown as ISkZone;
    expect(zonesOnScale([zone], 10, 15)).toEqual([{ from: 14, to: 15, state: States.Alarm }]);
  });

  it('cuts a zone at the ends of the scale, and leaves out the ones out of it or without a number', () => {
    expect(zonesOnScale([
      { state: States.Alarm, lower: 0, upper: 5 },
      { state: States.Warn, lower: 8, upper: 20 },
      { state: States.Alarm, lower: 20, upper: 30 },
      { state: States.Alert, lower: NaN }
    ], 10, 15)).toEqual([{ from: 10, to: 15, state: States.Warn }]);
  });
});

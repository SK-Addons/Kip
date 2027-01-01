import { describe, expect, it } from 'vitest';
import { States, type ISkDisplayScale, type ISkZone } from '../interfaces/signalk-interfaces';
import { convertedOr, scaleFor, zonesFor } from './inverse-units';

describe('zonesFor', () => {
  const zones: ISkZone[] = [{ state: States.Alarm, lower: 0, upper: 1 }, { state: States.Warn, lower: 1, upper: 2, message: 'High' }, { state: States.Nominal, lower: 5 }];

  it('exchanges the ends of the zones for a consumption: one that reaches 0 is open', () => {
    expect(zonesFor(zones, 'l/nm')).toEqual([
      { state: States.Alarm, lower: 1 }, { state: States.Warn, lower: 2, upper: 1, message: 'High' }, { state: States.Nominal, upper: 5 }
    ]);
  });

  it('leaves out a zone below 0, which no consumption reaches', () => {
    expect(zonesFor([{ state: States.Alarm, upper: 0 }], 'l/nm')).toEqual([]);
  });

  it('gives the same zones for every other unit', () => {
    for (const unit of ['nm/l', 'celsius', '', null]) expect(zonesFor(zones, unit)).toBe(zones);
  });
});

describe('scaleFor', () => {
  const scale: ISkDisplayScale = { lower: 1, upper: 4, type: 'linear' };

  it('exchanges the ends for a consumption; a scale from 0 has no upper end', () => {
    expect(scaleFor(scale, 'l/nm')).toEqual({ lower: 4, upper: 1, type: 'linear' });
    expect(scaleFor({ ...scale, lower: 0 }, 'l/nm').upper).toBeUndefined();
  });

  it('gives the same scale for every other unit', () => {
    expect(scaleFor(scale, 'nm/l')).toBe(scale);
    expect(scaleFor(undefined, 'l/nm')).toBeUndefined();
  });
});

describe('convertedOr', () => {
  it('gives the Signal K value without a conversion, but nothing for a consumption without a number', () => {
    expect(convertedOr(5, 'knots', 2)).toBe(5);
    expect(convertedOr(null, '', 2)).toBe(2);
    expect(convertedOr(null, 'l/nm', 0)).toBeNull();
  });
});

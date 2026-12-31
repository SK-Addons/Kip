import { describe, expect, it } from 'vitest';
import { type ISkZone, States } from '../../core/interfaces/signalk-interfaces';
import { zonesOnScale, zoneStateAt } from './zones-highlight.util';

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

  it('keeps a zone inside another one that passes the end of the scale', () => {
    expect(zonesOnScale([{ state: States.Warn, lower: 8, upper: 20 }, { state: States.Alarm, lower: 12, upper: 14 }], 10, 15)).toEqual([
      { from: 10, to: 15, state: States.Warn },
      { from: 12, to: 14, state: States.Alarm }
    ]);
  });
});

describe('zoneStateAt', () => {
  const engine: ISkZone[] = [
    { state: States.Alert, lower: 90, upper: 95 }, { state: States.Warn, lower: 95, upper: 100 }, { state: States.Alarm, lower: 100 }
  ];

  it.each([[80, null], [90, 'alert'], [94.9, 'alert'], [95, 'warn'], [100, 'alarm'], [500, 'alarm']])('gives the zone of %s', (value, state) => {
    expect(zoneStateAt(value, engine)).toBe(state);
  });

  it('gives the zone that starts last where two overlap', () => {
    expect(zoneStateAt(50, [{ state: States.Alarm, lower: 40, upper: 60 }, { state: States.Warn, lower: 0, upper: 100 }])).toBe('alarm');
  });

  it('gives the zone that ends first where two start together, in any order', () => {
    const battery: ISkZone[] = [{ state: States.Alarm, upper: 11.8 }, { state: States.Warn, upper: 12.2 }];
    for (const zones of [battery, [...battery].reverse()]) {
      expect(zoneStateAt(11.5, zones)).toBe('alarm');
      expect(zonesOnScale(zones, 10, 15).map(({ state }) => state)).toEqual(['warn', 'alarm']);
    }
  });
});

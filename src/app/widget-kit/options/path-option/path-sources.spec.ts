import { describe, expect, it } from 'vitest';
import type { DataService } from '../../../core/data/data.service';
import type { UnitsService } from '../../../core/data/units.service';
import { formatNumber } from '../../text/number-format.util';
import { sourceField } from './path-sources';

const at = (seconds: number) => new Date(Date.UTC(2027, 0, 1, 10, 0, seconds)).toISOString();
const units = {
  convertToUnit: (unit: string, value: number) => unit === 'latitudeMin' ? `45° N (${value})` : value * 2,
  getSymbol: (unit: string) => ({ deg: '°', knots: 'kn' })[unit] ?? ''
} as unknown as UnitsService;
const field = (sources: Record<string, unknown>, chosen = 'default', unit: string | null = 'knots') =>
  sourceField({ hasData: () => Object.keys(sources).length > 0, getPathObject: () => ({ sources }) } as unknown as DataService, 'self.path', chosen, unit, units);
const choices = (...args: Parameters<typeof field>) => field(...args).groups[0].choices.map(({ name, what }) => [name, what]);

describe('sourceField', () => {
  it('has Automatic alone for a path with one source', () => {
    expect(choices({ gps: { sourceValue: 3, sourceTimestamp: at(0) } })).toEqual([['Automatic', 'Signal K chooses the source']]);
  });

  it('gives each of several sources its value now, and says that they overwrite each other', () => {
    expect(choices({ one: { sourceValue: 3, sourceTimestamp: at(0) }, two: { sourceValue: 4, sourceTimestamp: at(1) } })).toEqual([
      ['Automatic', 'No priority in Signal K: last value shown'], ['one', `${formatNumber(6, 1)} kn now`], ['two', `${formatNumber(8, 1)} kn now`]
    ]);
  });

  it('gives the last value of a source that sends rarely, and no data for one that Signal K says is stale', () => {
    expect(choices({ one: { sourceValue: 3, sourceTimestamp: at(0) }, two: { sourceValue: 4, sourceTimestamp: at(50) }, three: { sourceValue: null, sourceTimestamp: at(50), sourceStaleSince: at(50) } })).toEqual([
      ['Automatic', 'Signal K chooses the source'], ['one', `${formatNumber(6, 1)} kn`], ['two', `${formatNumber(8, 1)} kn now`], ['three', 'No data now']
    ]);
  });

  it('writes a date, a text and a position as they are', () => {
    const two = (sourceValue: unknown) => ({ one: { sourceValue, sourceTimestamp: at(0) }, two: { sourceValue: null, sourceTimestamp: at(0) } });
    expect(choices(two('2027-01-01T10:00:00Z'), 'default', null)[1]).toEqual(['one', '2027-01-01T10:00:00Z now']);
    expect(choices(two(45), 'default', 'latitudeMin')[1]).toEqual(['one', '45° N (45) now']);
    expect(choices(two(45), 'default', 'deg')[1]).toEqual(['one', `${formatNumber(90, 1)}° now`]);
  });

  it('keeps the source chosen when it is gone, and only then says something under it', () => {
    const gps = { sourceValue: 3, sourceTimestamp: at(0) };
    expect(choices({ gps }, 'old').map(([name]) => name)).toEqual(['Automatic', 'gps', 'old']);
    expect(field({ gps }, 'old').hint).toBe('No data now');
    expect(field({ gps }, 'default').hint).toBe('Signal K chooses the source');
    expect(field({ gps }, 'gps').hint).toBeUndefined();
  });

  it('says nothing of the source of a path without data', () => {
    expect(field({}).hint).toBeUndefined();
  });
});

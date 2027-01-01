import { describe, expect, it } from 'vitest';
import type { DataService } from '../../../core/data/data.service';
import { UNIT_GROUPS } from '../../../core/data/unit-list';
import type { UnitsService } from '../../../core/data/units.service';
import type { PathSpec } from '../../../core/widget/widget-options';
import { choosePath, type OpenedPath, openPath, openUnit, pathError } from './path-rules';

const LATITUDE = 'self.navigation.position.latitude';
const group = (name: string) => UNIT_GROUPS.filter(known => known.group === name);
const SOURCES: Record<string, string[]> = { [LATITUDE]: ['gps'], 'self.speed': ['log', 'gps'], 'self.power': ['meter'] };
const data = {
  hasData: (path: string) => path in SOURCES,
  getPathObject: (path: string) => SOURCES[path] ? { sources: Object.fromEntries(SOURCES[path].map(source => [source, {}])) } : null
} as unknown as DataService;
const units = {
  getConversionsForPath: (path: string, asNumber?: boolean) => ({
    [LATITUDE]: { base: asNumber ? 'pdeg' : 'latitudeMin', conversions: group('Position') },
    'self.speed': { base: 'knots', conversions: group('Speed') }
  })[path] ?? { base: 'unitless', conversions: group('Unitless') }
} as unknown as UnitsService;

describe('pathError', () => {
  const any = { ownOnly: false, publishedOnly: true };
  const error = (path: string | null, opened?: OpenedPath, pathRequired?: boolean) =>
    pathError({ ...data, getPathsAndMetaByType: () => Object.keys(SOURCES).map(known => ({ path: known })) } as unknown as DataService, path, { pathType: 'number', pathRequired }, any, opened)?.message;

  it('takes a path with data, and one without only as the form opened it', () => {
    expect(error('self.speed')).toBeUndefined();
    expect(error('self.gone', { path: 'self.gone', canWait: true })).toBeUndefined();
    expect(error('self.gone', { path: 'self.gone', canWait: false })).toBe('No data now. Choose another path.');
    expect(error('self.gone', { path: 'self.speed', canWait: true })).toBe('Unknown path. Choose one from the list.');
  });

  it('asks for a path only when the widget needs one', () => {
    expect(error(null)).toBe('Choose a path.');
    expect(error(null, undefined, false)).toBeUndefined();
  });
});

describe('openUnit', () => {
  const open = (path: string, unit: string | null) => openUnit(path, unit, { pathType: 'number' }, data, units);

  it('keeps the unit saved, even one that is not for the path', () => {
    expect(open('self.speed', 'kph')).toBe('kph');
    expect(open('self.power', 'W')).toBe('W');
    expect(open('self.unknown', 'kph')).toBe('kph');
  });

  it('gives a position that was in degrees of an angle the degrees of a position', () => {
    expect(open(LATITUDE, 'deg')).toBe('pdeg');
    expect(open(LATITUDE, 'latitudeSec')).toBe('latitudeSec');
    // The right number: it stays as the user sees it.
    expect(open(LATITUDE, 'unitless')).toBe('unitless');
  });

  it('starts with the unit of the path, and takes the two ways to have none for one', () => {
    expect(open('self.speed', '')).toBe('knots');
    expect(open('self.speed', ' ')).toBe('unitless');
  });
});

describe('the settings of a path', () => {
  const spec: PathSpec = { pathType: 'number' };
  const settings = { path: 'self.speed', source: 'gps', sampleTime: 500, convertUnitTo: 'kph' };

  it('are opened as they were saved, a source and a sample time given to those without', () => {
    expect(openPath(settings, spec, data, units)).toEqual(settings);
    expect(openPath({ ...settings, path: 'self.unknown' }, spec, data, units)).toEqual({ ...settings, path: 'self.unknown' });
    expect(openPath({ path: null, source: null, sampleTime: undefined as unknown as number }, spec, data, units)).toEqual({ path: null, source: 'default', sampleTime: 500 });
  });

  it('follow the path chosen: its unit, and the source only when it still has it', () => {
    expect(choosePath(settings, spec, data, units)).toEqual({ ...settings, convertUnitTo: 'knots' });
    expect(choosePath({ ...settings, path: LATITUDE, source: 'log' }, spec, data, units)).toEqual({ ...settings, path: LATITUDE, source: 'default', convertUnitTo: 'latitudeMin' });
    // Typed again after a slip, its instrument off: nothing is lost.
    expect(choosePath({ ...settings, path: 'self.unknown' }, spec, data, units)).toEqual({ ...settings, path: 'self.unknown' });
  });

  it('leave alone a unit that the widget sets', () => {
    expect(openPath({ ...settings, convertUnitTo: '' }, { ...spec, showConvertUnitTo: false }, data, units).convertUnitTo).toBe('');
  });

  it('start with a number where the widget draws the value, as a gauge does with a latitude', () => {
    const numeric = { ...spec, numericUnitsOnly: true };
    expect(choosePath({ ...settings, path: LATITUDE }, numeric, data, units).convertUnitTo).toBe('pdeg');
    expect(openPath({ ...settings, path: LATITUDE, convertUnitTo: '' }, numeric, data, units).convertUnitTo).toBe('pdeg');
  });
});

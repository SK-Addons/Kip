import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UnitsService } from './units.service';
import { ConfigService } from '../config/config.service';
import { fakeConfigService } from '../../../test-helpers/config.test-helper';
import { DataService } from './data.service';

/** Every unit in the metadata of Signal K 2.38 (`@signalk/path-metadata`). */
const SIGNALK_UNITS = ['m', 'rad', 'm/s', 's', 'deg', 'rad/s', 'K', 'Pa', 'ratio', 'kg/m3', 'Lux', 'V', 'A', 'C', 'Hz', 'VAR', 'W', 'VA', '%', 'J', 'm3', 'Pa.s', 'm3/s', 'm2', 'kg'];

describe('UnitsService', () => {
  /** The unit that Signal K gives the path asked for. */
  let signalKUnit: string | null = null;
  const service = (): UnitsService => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UnitsService,
        { provide: ConfigService, useValue: fakeConfigService({ unitDefaults: { Speed: 'kph', Angle: 'deg' } }) },
        { provide: DataService, useValue: { getPathUnitType: () => signalKUnit } }
      ]
    });
    return TestBed.inject(UnitsService);
  };

  it('returns the short symbol of long measure names', () => {
    const units = service();
    expect(units.getSymbol('knots')).toBe('kn');
    expect(units.getSymbol('celsius')).toBe('°C');
    expect(units.getSymbol('deg')).toBe('°');
    expect(units.getSymbol('m3')).toBe('m³');
  });

  it('returns measures that are already symbols as is', () => {
    const units = service();
    expect(units.getSymbol('kph')).toBe('kph');
    expect(units.getSymbol('kPa')).toBe('kPa');
  });

  it('converts metres per joule to kilometres per joule', () => {
    expect(service().convertToUnit('km/J', 1500)).toBeCloseTo(1.5);
  });

  it.each([
    ['knots', 'kph', 20, 37.04], ['kph', 'knots', 37.04, 20], ['celsius', 'fahrenheit', 100, 212], ['fahrenheit', 'celsius', 32, 0], ['percent', 'ratio', 50, 0.5]
  ])('converts from %s to %s', (from, to, value, expected) => {
    expect(service().convertBetween(from, to, value)).toBeCloseTo(expected);
  });

  it('comes back to the same number from every unit that writes one', () => {
    const units = service();
    const measures = units.getConversions().flatMap(group => group.units.map(unit => unit.measure));
    const numeric = measures.filter(measure => typeof units.convertToUnit(measure, 1) === 'number');
    expect(numeric.length).toBeGreaterThan(50);
    for (const measure of numeric) {
      expect(units.convertBetween(measure, measure, 12.5), measure).toBeCloseTo(12.5, 6);
    }
  });

  it('has no conversion with a unit that writes a text, or an unknown one', () => {
    const units = service();
    expect(units.convertBetween('s', 'D HH:MM:SS', 90)).toBeNull();
    expect(units.convertBetween('D HH:MM:SS', 's', 90)).toBeNull();
    expect(units.convertBetween('', 'knots', 5)).toBeNull();
  });

  it('returns no unit for unitless measures and empty input', () => {
    const units = service();
    expect(units.getSymbol('unitless')).toBe('');
    expect(units.getSymbol('ratio')).toBe('');
    expect(units.getSymbol(null)).toBe('');
  });

  it.each([
    ['latitudeMin', 45.508333, "45° 30.50' N"],
    ['latitudeMin', -5.05, "5° 03.00' S"],
    ['longitudeMin', -73.25, "73° 15.00' W"],
    ['latitudeSec', -45.508333, "45° 30' 30.00\" S"],
    ['longitudeSec', 2.5, "2° 30' 00.00\" E"]
  ])('shows a position in %s', (unit, value, expected) => {
    expect(TestBed.inject(UnitsService).convertToUnit(unit, value)).toBe(expected);
  });

  describe('the units of a path', () => {
    const of = (unit: string | null, path = 'self.any.path') => {
      signalKUnit = unit;
      const { base, conversions, noUnit } = service().getConversionsForPath(path);
      return { base, noUnit, groups: conversions.map(({ group }) => group), measures: conversions.flatMap(({ units }) => units.map(({ measure }) => measure)) };
    };

    it.each(SIGNALK_UNITS)('are of one kind, the one of its unit in Signal K: %s', unit => {
      const { base, groups, measures } = of(unit);

      expect(groups).toHaveLength(1);
      expect(groups).not.toEqual(['Unitless']);
      expect(measures).toContain(base);
    });

    it('start with the one the user prefers', () => {
      expect(of('m/s').base).toBe('kph');
      expect(of('kg').base).toBe('kg');
    });

    it('are angles for radians, and never for degrees, which Signal K gives to the coordinates', () => {
      expect(of('rad')).toMatchObject({ base: 'deg', groups: ['Angle'] });
      expect(of('deg', 'self.navigation.racing.startLinePort.latitude')).toMatchObject({ base: 'latitudeMin', measures: ['pdeg', 'latitudeMin', 'latitudeSec'] });
      expect(of('deg', 'self.navigation.position.longitude')).toMatchObject({ base: 'longitudeMin', measures: ['pdeg', 'longitudeMin', 'longitudeSec'] });
      expect(of('deg', 'self.plugin.heading')).toMatchObject({ base: 'pdeg', measures: ['pdeg'] });
    });

    it('are those of a position for a coordinate without a unit, such as the next waypoint', () => {
      expect(of(null, 'self.navigation.courseGreatCircle.nextPoint.position.latitude')).toMatchObject({ base: 'latitudeMin', noUnit: undefined });
    });

    it('write no text for what draws the value, such as a chart', () => {
      signalKUnit = 'deg';
      const position = service().getConversionsForPath('self.navigation.position.latitude', true);
      expect([position.base, position.conversions.flatMap(({ units }) => units).length]).toEqual(['pdeg', 1]);
      signalKUnit = 's';
      expect(service().getConversionsForPath('self.any.path', true).conversions[0].units.map(({ measure }) => measure)).not.toContain('D HH:MM:SS');
    });

    it('are all of them when Signal K gives no unit', () => {
      const { base, noUnit, groups } = of(null);
      expect([base, noUnit]).toEqual(['unitless', true]);
      expect(groups.length).toBeGreaterThan(20);
    });

    it('convert nothing from a unit that is not an SI one: its value would be converted twice', () => {
      expect(of('kWh')).toMatchObject({ base: 'unitless', measures: ['unitless'], noUnit: undefined });
      expect(of('%')).toMatchObject({ base: 'percentraw', measures: ['percentraw'] });
    });
  });

  it('has a conversion, a name and one place for each unit', () => {
    const units = service();
    const all = units.getConversions().flatMap(group => group.units);
    expect(new Set(all.map(({ measure }) => measure)).size).toBe(all.length);
    for (const { measure, name } of all) {
      expect(units.convertToUnit(measure, 1), measure).not.toBeNull();
      expect(name.trim(), measure).toBeTruthy();
    }
  });

  it.each([
    ['kg', 'lb', 1, 2.2046], ['m2', 'ft2', 1, 10.7639], ['VA', 'kVA', 1500, 1.5], ['N', 'lbf', 1, 0.2248], ['Nm', 'lbf.ft', 1, 0.7376], ['kg/s', 'kg/h', 1, 3600],
    ['Pa/s', 'hPa/h', 1, 36], ['m/s2', 'gravity', 9.80665, 1], ['rad/s2', 'deg/s2', Math.PI, 180], ['Pa.s', 'cP', 1, 1000], ['T', 'uT', 0.00005, 50], ['kg/s', 'lb/h', 1, 7936.64]
  ])('converts the SI units of Signal K: %s to %s', (from, to, value, expected) => {
    expect(service().convertBetween(from, to, value)).toBeCloseTo(expected, 2);
  });
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UnitsService } from './units.service';
import { ConfigService } from '../config/config.service';
import { fakeConfigService } from '../../../test-helpers/config.test-helper';
import { DataService } from './data.service';

describe('UnitsService', () => {
  const service = (): UnitsService => {
    TestBed.configureTestingModule({
      providers: [
        UnitsService,
        { provide: ConfigService, useValue: fakeConfigService({ unitDefaults: {} }) },
        { provide: DataService, useValue: {} }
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
});

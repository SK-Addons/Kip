import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { DataService } from './data.service';
import { SettingsService } from './settings.service';
import { UnitsService } from './units.service';

describe('Fuel distance units', () => {
  let units: UnitsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        UnitsService,
        { provide: DataService, useValue: { getPathUnitType: () => 'm/m3' } },
        { provide: SettingsService, useValue: { getDefaultUnitsAsO: () => of({ 'Fuel Distance': 'nm/l' }) } }
      ]
    });
    units = TestBed.inject(UnitsService);
  });

  it('offers consumption without changing the preferred economy unit', () => {
    const options = units.getConversionsForPath('propulsion.port.fuel.economy');
    expect(options.base).toBe('nm/l');
    expect(options.conversions[0].units.map(unit => unit.measure)).toContain('l/nm');
  });

  it('displays two nautical miles per liter as half a liter per nautical mile', () => {
    expect(units.convertToUnit('nm/l', 3704000)).toBeCloseTo(2);
    expect(units.convertToUnit('l/nm', 3704000)).toBeCloseTo(0.5);
    expect(units.convertToUnit('l/nm', 926000)).toBeCloseTo(2);
  });

  it('does not display a consumption rate for zero or invalid economy', () => {
    for (const value of [0, -1, NaN, Infinity]) {
      expect(units.convertToUnit('l/nm', value)).toBeNull();
    }
  });
});

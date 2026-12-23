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

  it('returns no unit for unitless measures and empty input', () => {
    const units = service();
    expect(units.getSymbol('unitless')).toBe('');
    expect(units.getSymbol('ratio')).toBe('');
    expect(units.getSymbol(null)).toBe('');
  });
});

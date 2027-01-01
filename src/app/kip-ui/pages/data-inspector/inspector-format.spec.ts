import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { UnitsService } from '../../../core/data/units.service';
import { formatNumber } from '../../../widget-kit/text/number-format.util';
import { formatInspectorNumber } from './inspector-format';

describe('formatInspectorNumber', () => {
  let units: UnitsService;

  beforeEach(() => { units = TestBed.inject(UnitsService); });

  it('writes a number with the decimals it needs: three under 10, else two', () => {
    expect(formatInspectorNumber(1.23456, null, units)).toBe(formatNumber(1.235, 3));
    expect(formatInspectorNumber(12.3456, null, units)).toBe(formatNumber(12.35, 2));
    expect(formatInspectorNumber(12, null, units)).toBe('12');
  });

  it('has no number for the consumption of a stopped boat', () => {
    expect(formatInspectorNumber(0, 'l/nm', units)).toBe('-- L/nm');
  });

  it('keeps the text of a unit that writes one', () => {
    expect(formatInspectorNumber(90, 'D HH:MM:SS', units)).toContain('0:01:30');
    expect(formatInspectorNumber(48.8566, 'latitudeMin', units)).toBe("48° 51.40' N");
  });
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UnitsService } from '../../../core/data/units.service';
import { formatDuration, formatPosition } from './notification-format';

const MINUTE = 60_000;

describe('notification formats', () => {
  it.each([
    [-5, '< 1 min'], [59_999, '< 1 min'], [MINUTE, '1 min'], [59 * MINUTE, '59 min'], [62 * MINUTE, '1 h 02 min'],
    [(23 * 60 + 59) * MINUTE, '23 h 59 min'], [(8 * 24 + 3) * 60 * MINUTE, '8 d 3 h']
  ])('writes a time of %s ms as %s', (elapsed, text) => {
    expect(formatDuration(elapsed)).toBe(text);
  });

  it('writes a position as on the radio, the longitude in three digits', () => {
    const units = TestBed.inject(UnitsService);
    expect(formatPosition({ latitude: 45.465, longitude: -73.502 }, units)).toEqual(["45° 27.90' N", "073° 30.12' W"]);
    expect(formatPosition({ latitude: -5.5, longitude: 120 }, units)).toEqual(["05° 30.00' S", "120° 00.00' E"]);
    expect(formatPosition({ latitude: 45 }, units)).toBeNull();
    expect(formatPosition(undefined, units)).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UnitsService } from '../../../core/data/units.service';
import { formatNumber as n } from '../../../widget-kit/text/number-format.util';
import { formatDirection, formatDuration, formatMeasure, formatPosition, formatTime } from './notification-format';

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

  it('writes the date of a time that is not today\'s', () => {
    const now = new Date();
    expect(formatTime(now.toISOString(), now.getTime())).toMatch(/^\d\d:\d\d$/);
    expect(formatTime(new Date(2020, 11, 29, 23, 40).toISOString(), new Date(2020, 11, 30, 0, 5).getTime())).toBe('Dec 29, 23:40');
    expect(formatTime('2026-01-01T07:21:00.000Z', Date.parse('2026-01-01T23:00:00.000Z'), 'UTC')).toBe('07:21 UTC');
    expect(formatTime('2025-12-31T23:50:00.000Z', Date.parse('2026-01-01T00:05:00.000Z'), 'UTC')).toBe('Dec 31, 23:50 UTC');
  });

  it('gives a measure the decimals its size needs, and a direction three digits', () => {
    expect([0.336, -3.24, 11.62, 100.4].map(formatMeasure)).toEqual([n(0.34, 2), n(-3.2, 1), n(11.6, 1), '100']);
    expect([48.2, 359.7, 0].map(formatDirection)).toEqual(['048', '000', '000']);
  });
});

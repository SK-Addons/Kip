import { describe, expect, it } from 'vitest';
import { RawReadings, ValueAliases } from './electrical-meta';

const FIELDS = new ValueAliases<'voltage'>({ voltage: ['acout.voltage', 'ac.voltage'] });
const reading = (value: number | null, path = 'p') => ({ value, state: null, path });

describe('ValueAliases', () => {
  it('reads a field from its first key that has a value', () => {
    const readings: RawReadings = {};
    FIELDS.store(readings, 'ac.voltage', reading(230));
    expect(FIELDS.resolve(readings, 'voltage')?.value).toBe(230);

    FIELDS.store(readings, 'acout.voltage', reading(231));
    expect(FIELDS.resolve(readings, 'voltage')?.value).toBe(231);
  });

  it('shows no reading when the preferred key goes null, not the other key\'s older value', () => {
    const readings: RawReadings = {};
    FIELDS.store(readings, 'ac.voltage', reading(229));
    FIELDS.store(readings, 'acout.voltage', reading(231));
    FIELDS.store(readings, 'acout.voltage', reading(null));

    expect(FIELDS.resolve(readings, 'voltage')?.value).toBeNull();
  });

  it('reads the next key when the preferred one never had a value', () => {
    const readings: RawReadings = {};
    FIELDS.store(readings, 'acout.voltage', reading(null));
    FIELDS.store(readings, 'ac.voltage', reading(230));

    expect(FIELDS.resolve(readings, 'voltage')?.value).toBe(230);
  });

  it('is null when none of the field\'s keys was received', () => {
    expect(FIELDS.resolve({}, 'voltage')).toBeNull();
  });
});

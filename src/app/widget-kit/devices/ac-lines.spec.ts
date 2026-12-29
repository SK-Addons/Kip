import { describe, expect, it } from 'vitest';
import { NO_READING, type Reading } from '../../core/widget/widget-reading';
import { type AcLine, areLinesOff, averageVoltage, busiestLine, linePower, totalOf } from './ac-lines';

describe('AC lines', () => {
  const reading = (value: number | null): Reading<number> => ({ ...NO_READING, value, received: true });
  const stale = (value: number): Reading<number> => ({ ...reading(value), staleness: { ...NO_READING.staleness, stale: true } });
  const line = (parts: Partial<AcLine>): AcLine => ({ voltage: NO_READING, current: NO_READING, power: NO_READING, ...parts });

  it('totals what the lines send, without the ones that never do', () => {
    expect(totalOf([reading(500), NO_READING, reading(400)], 'W')).toMatchObject({ value: 900, unit: 'W', received: true });
    expect(totalOf([NO_READING], 'W')).toMatchObject({ value: null, unit: 'W', received: false });
  });

  it('gives no total while a line has no value, and a stale one with a stale line', () => {
    expect(totalOf([reading(500), reading(null)], 'W').value).toBeNull();
    expect(totalOf([reading(500), stale(400)], 'W')).toMatchObject({ value: 900, staleness: { stale: true } });
  });

  it('averages the voltages that have a value', () => {
    expect(averageVoltage([line({ voltage: reading(118) }), line({ voltage: reading(122) }), line({})]).value).toBe(120);
    expect(averageVoltage([line({}), line({})]).value).toBeNull();
  });

  it('says the lines are off when all the voltages are low', () => {
    expect(areLinesOff([line({ voltage: reading(0) }), line({ voltage: reading(3) })])).toBe(true);
    expect(areLinesOff([line({ voltage: reading(0) }), line({ voltage: reading(230) })])).toBe(false);
    expect(areLinesOff([line({})])).toBe(false);
  });

  it('gives the power a line sends, else the one worked out', () => {
    expect(linePower(line({ voltage: reading(230), current: reading(2), power: reading(400) })).value).toBe(400);
    expect(linePower(line({ voltage: reading(230), current: reading(2) }))).toMatchObject({ value: 460, received: true });
    // Its voltage alone gives no power: the line is left out of a total.
    expect(linePower(line({ voltage: reading(230) })).received).toBe(false);
    expect(linePower(line({ voltage: reading(230), current: reading(null) }))).toMatchObject({ value: null, received: true });
  });

  it('takes the fullest line, stale when the current of any line is', () => {
    expect(busiestLine([{ pct: 20, current: reading(8) }, { pct: 60, current: reading(6) }])).toMatchObject({ pct: 60, current: { value: 6, staleness: { stale: false } } });
    expect(busiestLine([{ pct: 20, current: stale(8) }, { pct: 60, current: reading(6) }])).toMatchObject({ pct: 60, current: { value: 6, staleness: { stale: true } } });
  });
});

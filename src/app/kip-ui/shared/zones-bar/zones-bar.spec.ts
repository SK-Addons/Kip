import { describe, expect, it } from 'vitest';
import type { ISkZone, TState } from '../../../core/interfaces/signalk-interfaces';
import { formatNumber as n } from '../../../widget-kit/text/number-format.util';
import { zonesBar } from './zones-bar';

describe('zonesBar', () => {
  const battery: ISkZone[] = [{ state: 'alarm', upper: 11.8 }, { state: 'warn', lower: 11.8, upper: 12.4 }];
  const marks = (value: number, zones: ISkZone[], range: { min: number; max: number } | null, state: TState = zones[0].state) =>
    zonesBar(value, zones, range, state)!.marks.map(({ text, crossed }) => crossed ? `[${text}]` : text).sort();

  it('places the value and the zones on the scale of Signal K', () => {
    const bar = zonesBar(11.6, battery, { min: 10, max: 15 }, 'alarm')!;
    expect(bar.at).toBeCloseTo(32);
    expect(bar.bands.map(({ left, width, color }) => [Math.round(left), Math.round(width), color])).toEqual([
      [0, 36, 'var(--kip-zone-alarm-color)'], [36, 12, 'var(--kip-zone-warn-color)']
    ]);
    expect(zonesBar(20, battery, { min: 10, max: 15 }, 'alarm')!.at).toBe(100);
  });

  it('writes the two ends and the limits, the one that was crossed apart', () => {
    expect(marks(35, [{ state: 'warn', lower: 30, upper: 60 }, { state: 'alarm', lower: 60 }], { min: 0, max: 100 })).toEqual(['0', '100', '60', '[30]']);
    // In a zone with two limits, the crossed one has nothing worse behind it, near or not.
    expect(marks(9, [{ state: 'alarm', upper: 8 }, { state: 'alert', lower: 8, upper: 40 }], { min: 0, max: 100 }, 'alert')).toContain('[40]');
    expect(marks(13, battery, { min: 10, max: 15 }, 'normal').some(mark => mark.startsWith('['))).toBe(false);
  });

  it('follows the state of Signal K on a limit, and marks nothing in a zone that is no alert', () => {
    const zones: ISkZone[] = [{ state: 'warn', lower: 30, upper: 60 }, { state: 'alarm', lower: 60 }];
    expect(marks(60, zones, { min: 0, max: 100 }, 'alarm')).toContain('[60]');
    expect(marks(12, [{ state: 'normal', lower: 11, upper: 14 }, { state: 'alarm', lower: 14 }], { min: 0, max: 20 }, 'normal')).toEqual(['0', '11', '14', '20']);
  });

  it('writes small limits with the decimals they need', () => {
    expect(marks(0.001, [{ state: 'warn', lower: 0.002, upper: 0.004 }], { min: 0, max: 0.006 }, 'normal')).toEqual(['0', n(0.002, 3), n(0.004, 3), n(0.006, 3)]);
  });

  it('leaves out a number that would touch another one, never the one that was crossed', () => {
    expect(marks(11.6, [{ state: 'alarm', upper: 11.8 }, { state: 'warn', lower: 11.8, upper: 11.9 }], { min: 11.7, max: 15 })).toEqual(['15', `[${n(11.8, 1)}]`]);
  });

  it('goes a little beyond the limits when Signal K gives no scale', () => {
    const bar = zonesBar(12, battery, null, 'warn')!;
    expect(bar.marks[0].text).not.toBe('');
    expect(bar.at).toBeGreaterThan(0);
    expect(bar.bands[0].left).toBe(0);
    expect(zonesBar(5, [{ state: 'alarm', lower: 0 }], null, 'alarm')!.at).toBe(100);
  });

  it('places the zones alone without a value', () => {
    const bar = zonesBar(null, battery, { min: 10, max: 15 }, 'alarm')!;
    expect(bar.at).toBeNull();
    expect(bar.bands).toHaveLength(2);
    expect(bar.marks.some(({ crossed }) => crossed)).toBe(false);
  });

  it('has no bar without limits', () => {
    expect(zonesBar(5, [], { min: 0, max: 10 }, null)).toBeNull();
  });
});

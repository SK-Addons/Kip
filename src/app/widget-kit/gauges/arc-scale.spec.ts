import { describe, expect, it } from 'vitest';
import { ARC_SCALE, buildArcScale } from './arc-scale';

describe('buildArcScale', () => {
  const scale = buildArcScale({
    cx: 150, cy: 150, radius: 102,
    min: -20, max: 20, minAngle: 110, maxAngle: 70,
    minorStep: 5, majorStep: 10, labels: [-20, 0],
  });
  const count = (path: string) => (path.match(/M/g) ?? []).length;

  it('maps values to angles between the ends, held at the ends', () => {
    expect(scale.angle(-20)).toBe(110);
    expect(scale.angle(5)).toBe(85);
    expect(scale.angle(60)).toBe(70);
  });

  it('puts a major tick every major step and a minor one between', () => {
    expect(count(scale.majorTicks)).toBe(5);
    expect(count(scale.minorTicks)).toBe(4);
  });

  it('runs the ticks out from the band, and centres the numerals beyond them', () => {
    // At 90° (value 0 here), ticks and numerals lie on the centre line, to the right.
    const outer = 102 + ARC_SCALE.band;
    const zero = scale.labels[1];
    expect(zero).toEqual({ x: 150 + outer + ARC_SCALE.labelGap, y: 150, text: '0' });
    expect(scale.labels[0].text).toBe('20');
    expect(scale.majorTicks).toContain(`M${150 + outer + ARC_SCALE.majorTick}.00 150.00L${150 + outer}.00 150.00`);
  });

  it('draws the needle across the band at 12 o\'clock and turns it about the centre', () => {
    expect(scale.needle).toBe('M150 46L150 28');
    const needle = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    scale.turnNeedle(needle, -5);
    expect(needle.getAttribute('transform')).toBe('rotate(95 150 150)');
  });
});

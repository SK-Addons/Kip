import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SvgDialGaugeComponent } from './svg-dial-gauge.component';

describe('SvgDialGaugeComponent', () => {
  let fixture: ComponentFixture<SvgDialGaugeComponent>;

  const setInputs = (inputs: Record<string, unknown>): void => {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  };
  const query = (selector: string): Element | null => fixture.nativeElement.querySelector(selector);
  const queryAll = (selector: string): Element[] => Array.from(fixture.nativeElement.querySelectorAll(selector));
  /** Start point of an SVG path's first move command. */
  const pathStart = (selector: string): [number, number] => {
    const m = /^M([\d.e-]+)[ ,]([\d.e-]+)/.exec(query(selector)?.getAttribute('d') ?? '');
    return [Number(m?.[1]), Number(m?.[2])];
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SvgDialGaugeComponent] }).compileComponents();
    fixture = TestBed.createComponent(SvgDialGaugeComponent);
  });

  it('renders label, value text and unit', () => {
    setInputs({ label: 'RPM', valueText: '2150', unit: 'rpm', value: 2150, min: 0, max: 4000, majorTicks: [0, 1000, 2000, 3000, 4000] });
    expect(query('.label')?.textContent?.trim()).toBe('RPM');
    expect(query('.value')?.textContent?.trim()).toBe('2150');
    expect(query('.value-unit')?.textContent?.trim()).toBe('rpm');
    expect(query('svg')?.getAttribute('aria-label')).toBe('RPM 2150 rpm');
  });

  it('draws the given numerals and one zone band per highlight', () => {
    setInputs({
      value: 50, min: 0, max: 100, majorTicks: [0, 25, 50, 75, 100], labelTicks: [0, 25, 50, 75, 100],
      highlights: [{ from: 80, to: 90, color: 'orange' }, { from: 90, to: 100, color: 'red' }],
    });
    expect(queryAll('.numeral').map(n => n.textContent?.trim())).toEqual(['0', '25', '50', '75', '100']);
    const zones = queryAll('.zone');
    expect(zones.length).toBe(2);
    expect(zones[1].getAttribute('fill')).toBe('red');
  });

  it('starts the bar at the lower-left end by default', () => {
    setInputs({ value: 30, min: 0, max: 100, majorTicks: [0, 50, 100] });
    const [x, y] = pathStart('.bar');
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
  });

  it('grows the bar from the lower-right end when barStart is right', () => {
    setInputs({ value: 30, min: 0, max: 100, majorTicks: [0, 50, 100], barStart: 'right' });
    // The arc is drawn from its lower angle: the value end, upper right of the dial.
    const [x, y] = pathStart('.bar');
    expect(x).toBeGreaterThan(0);
    expect(y).toBeLessThan(0);
  });

  it('draws the zone bands as wide as the highlightsWidth setting', () => {
    // d3 ring arc: outer arc then inner arc, radii in the A commands.
    const bandWidth = (): number => {
      const radii = [...(queryAll('.zone')[0].getAttribute('d') ?? '').matchAll(/A([\d.]+),/g)].map(m => Number(m[1]));
      return Math.max(...radii) - Math.min(...radii);
    };
    setInputs({ value: 50, min: 0, max: 100, majorTicks: [0, 50, 100], highlights: [{ from: 80, to: 100, color: 'red' }], zoneWidth: 5 });
    expect(bandWidth()).toBeCloseTo(7, 0);
    setInputs({ zoneWidth: 15 });
    expect(bandWidth()).toBeCloseTo(21, 0);
  });

  it('capacity mode hides ticks and zones and draws a full track ring', () => {
    setInputs({
      mode: 'capacity', value: 60, min: 0, max: 100, majorTicks: [0, 50, 100],
      highlights: [{ from: 0, to: 10, color: 'red' }],
    });
    expect(queryAll('.numeral').length).toBe(0);
    expect(queryAll('.zone').length).toBe(0);
    expect(query('path.track')).not.toBeNull();
    expect(query('.bar')).not.toBeNull();
  });

  it('moves numerals outward only when the bar is hidden', () => {
    const numeralRadius = (): number => {
      const n = queryAll('.numeral')[0];
      const x = Number(n.getAttribute('x')) - 150;
      const y = Number(n.getAttribute('y')) - 6 - 150;
      return Math.round(Math.hypot(x, y));
    };
    setInputs({ value: 30, min: 0, max: 100, majorTicks: [0, 50, 100], labelTicks: [0, 50, 100] });
    expect(numeralRadius()).toBe(82);
    setInputs({ showBar: false });
    expect(numeralRadius()).toBe(95);
  });

  it('omits the bar and track when showBar is false', () => {
    setInputs({ value: 30, min: 0, max: 100, majorTicks: [0, 100], showBar: false, showNeedle: true });
    expect(query('.bar')).toBeNull();
    expect(query('.track')).toBeNull();
    expect(query('.needle-shape')).not.toBeNull();
  });

  it('draws each needle style', () => {
    setInputs({ value: 50, min: 0, max: 100, majorTicks: [0, 100], showNeedle: true, needleStyle: 'cursor' });
    expect(query('line.needle')).not.toBeNull();
    expect(query('.needle-shape')).toBeNull();

    // Value 50 sits at 12 o'clock: the floating needle stays clear of the centre readout,
    // the pointer sits out on the bezel.
    const yRange = (): [number, number] => {
      const ys = (query('.needle-shape')?.getAttribute('points') ?? '').split(' ').map(p => Number(p.split(',')[1]));
      return [Math.min(...ys), Math.max(...ys)];
    };
    setInputs({ needleStyle: 'floating' });
    expect(query('line.needle')).toBeNull();
    const [floatTop, floatBottom] = yRange();
    expect(150 - floatBottom).toBeGreaterThanOrEqual(55);
    expect(150 - floatTop).toBeLessThanOrEqual(126.01);

    setInputs({ needleStyle: 'pointer' });
    const [pointerTop, pointerBottom] = yRange();
    expect(150 - pointerBottom).toBeGreaterThan(126);
    expect(150 - pointerTop).toBeLessThanOrEqual(146);
  });

  it('grows the bar from the centre of the scale when barStart is middle', () => {
    setInputs({ value: 75, min: 0, max: 100, majorTicks: [0, 50, 100], barStart: 'middle' });
    // Starts at 12 o'clock (rounded end offsets it slightly).
    const [x, y] = pathStart('.bar');
    expect(Math.abs(x)).toBeLessThan(6);
    expect(y).toBeLessThan(-90);
  });

  it('hides the bar and needle with no reading (null), and draws them again on the next value', () => {
    setInputs({ value: 30, min: 0, max: 100, majorTicks: [0, 100], showNeedle: true });
    expect(query('.bar')?.getAttribute('d')).not.toBe('');

    setInputs({ value: null });
    expect(query('.bar')?.getAttribute('d')).toBe('');
    expect(query('.needle-shape')?.getAttribute('visibility')).toBe('hidden');

    setInputs({ value: 60 });
    expect(query('.bar')?.getAttribute('d')).not.toBe('');
    expect(query('.needle-shape')?.hasAttribute('visibility')).toBe(false);
  });
});

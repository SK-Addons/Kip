import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../../core/interfaces/signalk-interfaces';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import { formatNumber } from '../../../core/utils/number-format.util';
import { SvgDialGaugeComponent } from './svg-dial-gauge.component';

describe('SvgDialGaugeComponent', () => {
  let fixture: ComponentFixture<SvgDialGaugeComponent>;

  const setInputs = (inputs: Record<string, unknown>): void => {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  };
  const reading = (more: Partial<Reading<unknown>>): Reading<unknown> => ({ ...NO_READING, received: true, state: States.Normal, ...more });
  /** Shows a value, with the other inputs. */
  const show = (value: unknown, inputs: Record<string, unknown> = {}): void => setInputs({ reading: reading({ value }), ...inputs });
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
    setInputs({ label: 'RPM', reading: reading({ value: 2150, unit: 'rpm' }), decimals: 0, min: 0, max: 4000, majorTicks: [0, 1000, 2000, 3000, 4000] });
    expect(query('.label')?.textContent?.trim()).toBe('RPM');
    expect(query('.value')?.textContent?.trim()).toBe(formatNumber(2150, 0));
    expect(query('.value-unit')?.textContent?.trim()).toBe('rpm');
    expect(query('svg')?.getAttribute('aria-label')).toBe(`RPM ${formatNumber(2150, 0)} rpm`);
  });

  it('draws the given numerals and one band per zone of the reading', () => {
    setInputs({
      reading: reading({ value: 50, zones: [{ state: States.Warn, lower: 80, upper: 90 }, { state: States.Alarm, lower: 90 }] }),
      min: 0, max: 100, majorTicks: [0, 25, 50, 75, 100], labelTicks: [0, 25, 50, 75, 100],
    });
    expect(queryAll('.numeral').map(n => n.textContent?.trim())).toEqual(['0', '25', '50', '75', '100']);
    const zones = queryAll('.zone');
    expect(zones.length).toBe(2);
    expect(zones[1].getAttribute('fill')).toBe('var(--kip-zone-alarm-color)');
  });

  it('starts the bar at the lower-left end by default', () => {
    show(30, { min: 0, max: 100, majorTicks: [0, 50, 100] });
    const [x, y] = pathStart('.bar');
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
  });

  it('grows the bar from the lower-right end when barStart is right', () => {
    show(30, { min: 0, max: 100, majorTicks: [0, 50, 100], barStart: 'right' });
    // The arc is drawn from its lower angle: the value end, upper right of the dial.
    const [x, y] = pathStart('.bar');
    expect(x).toBeGreaterThan(0);
    expect(y).toBeLessThan(0);
  });

  it('draws the zone bands as wide as the zoneWidth setting', () => {
    // d3 ring arc: outer arc then inner arc, radii in the A commands.
    const bandWidth = (): number => {
      const radii = [...(queryAll('.zone')[0].getAttribute('d') ?? '').matchAll(/A([\d.]+),/g)].map(m => Number(m[1]));
      return Math.max(...radii) - Math.min(...radii);
    };
    setInputs({ reading: reading({ value: 50, zones: [{ state: States.Alarm, lower: 80 }] }), min: 0, max: 100, majorTicks: [0, 50, 100], zoneWidth: 5 });
    expect(bandWidth()).toBeCloseTo(7, 0);
    setInputs({ zoneWidth: 15 });
    expect(bandWidth()).toBeCloseTo(21, 0);
  });

  it('capacity mode hides ticks and zones and draws a full track ring', () => {
    setInputs({
      mode: 'capacity', reading: reading({ value: 60, zones: [{ state: States.Alarm, upper: 10 }] }), min: 0, max: 100, majorTicks: [0, 50, 100],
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
    show(30, { min: 0, max: 100, majorTicks: [0, 50, 100], labelTicks: [0, 50, 100] });
    expect(numeralRadius()).toBe(82);
    setInputs({ showBar: false });
    expect(numeralRadius()).toBe(95);
  });

  it('omits the bar and track when showBar is false', () => {
    show(30, { min: 0, max: 100, majorTicks: [0, 100], showBar: false, showNeedle: true });
    expect(query('.bar')).toBeNull();
    expect(query('.track')).toBeNull();
    expect(query('.needle-shape')).not.toBeNull();
  });

  it('draws each needle style', () => {
    show(50, { min: 0, max: 100, majorTicks: [0, 100], showNeedle: true, needleStyle: 'cursor' });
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
    show(75, { min: 0, max: 100, majorTicks: [0, 50, 100], barStart: 'middle' });
    // Starts at 12 o'clock (rounded end offsets it slightly).
    const [x, y] = pathStart('.bar');
    expect(Math.abs(x)).toBeLessThan(6);
    expect(y).toBeLessThan(-90);
  });

  it('hides the bar and needle with no reading (null), and draws them again on the next value', () => {
    show(30, { min: 0, max: 100, majorTicks: [0, 100], showNeedle: true });
    expect(query('.bar')?.getAttribute('d')).not.toBe('');

    show(null);
    expect(query('.bar')?.getAttribute('d')).toBe('');
    expect(query('.needle-shape')?.getAttribute('visibility')).toBe('hidden');

    show(60);
    expect(query('.bar')?.getAttribute('d')).not.toBe('');
    expect(query('.needle-shape')?.hasAttribute('visibility')).toBe(false);
  });

  it('blocks the number at the ends of the scale, in the zone colour of the true value', () => {
    setInputs({ reading: reading({ value: 130, state: States.Alarm }), min: 0, max: 100, decimals: 0, color: 'blue' });
    expect(query('.value')?.textContent).toBe('100');
    expect([query('.value'), query('.bar')].map(part => part?.getAttribute('fill'))).toEqual(Array(2).fill('var(--kip-zone-alarm-color)'));
    show(50);
    expect([query('.value'), query('.bar')].map(part => part?.getAttribute('fill'))).toEqual(['blue', 'blue']);
  });

  it('writes the given text in place of the number, and -- with no value', () => {
    show(2.15, { max: 4, valueText: '2150' });
    expect(query('.value')?.textContent).toBe('2150');
    show(null, { valueText: undefined });
    expect(query('.value')?.textContent).toBe('--');
  });

  it('is under the stale mask while the reading is stale', () => {
    setInputs({ reading: reading({ value: 7, staleness: { stale: true, since: null, lastValue: 7 } }) });
    expect(fixture.nativeElement.classList.contains('kip-stale-mask')).toBe(true);
    show(8);
    expect(fixture.nativeElement.classList.contains('kip-stale-mask')).toBe(false);
  });
});

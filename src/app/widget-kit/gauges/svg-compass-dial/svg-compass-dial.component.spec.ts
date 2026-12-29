import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../../core/interfaces/signalk-interfaces';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import { SvgCompassDialComponent } from './svg-compass-dial.component';

describe('SvgCompassDialComponent', () => {
  let fixture: ComponentFixture<SvgCompassDialComponent>;

  const setInputs = (inputs: Record<string, unknown>): void => {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  };
  const reading = (more: Partial<Reading<unknown>>): Reading<unknown> => ({ ...NO_READING, received: true, unit: '°', state: States.Normal, ...more });
  /** Shows a value, with the other inputs. */
  const show = (value: unknown, inputs: Record<string, unknown> = {}): void => setInputs({ reading: reading({ value }), ...inputs });
  const query = (selector: string): Element | null => fixture.nativeElement.querySelector(selector);
  const queryAll = (selector: string): Element[] => Array.from(fixture.nativeElement.querySelectorAll(selector));
  const labelAt = (text: string): { x: number; y: number } => {
    const el = queryAll('.card-label').find(l => l.textContent?.trim() === text);
    return { x: Number(el?.getAttribute('x')), y: Number(el?.getAttribute('y')) };
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SvgCompassDialComponent] }).compileComponents();
    fixture = TestBed.createComponent(SvgCompassDialComponent);
  });

  it('shows label, value with degree sign and compass direction', () => {
    show(214, { label: 'HDG' });
    expect(query('.label')?.textContent?.trim()).toBe('HDG');
    expect(query('.value')?.textContent?.trim()).toBe('214');
    expect(query('.value-unit')?.textContent?.trim()).toBe('°');
    expect(query('.unit')?.textContent?.trim()).toBe('SW');
  });

  it('labels the card with 8 compass points, or every 30° with numbers', () => {
    show(0);
    expect(queryAll('.card-label').map(l => l.textContent?.trim())).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
    setInputs({ useNumbers: true });
    expect(queryAll('.card-label').map(l => l.textContent?.trim()))
      .toEqual(['N', '30', '60', 'E', '120', '150', 'S', '210', '240', 'W', '300', '330']);
  });

  it('card mode turns the card so the heading sits under the fixed needle, labels upright', () => {
    show(90, { mode: 'card' });
    expect(query('svg > g')?.getAttribute('transform')).toBe('rotate(-90.00 150 150)');
    // East sits on the card at 90°, turned back upright around its own position.
    expect(labelAt('E').x).toBeGreaterThan(150);
    const east = queryAll('.card-label').find(l => l.textContent?.trim() === 'E');
    expect(east?.getAttribute('transform')).toMatch(/^rotate\(90\.00 /);
    // The needle stays at the top, base on the bezel, pointing down.
    const points = (query('polygon')?.getAttribute('points') ?? '').split(' ').map(p => p.split(',').map(Number));
    expect(points.every(([x]) => Math.abs(x - 150) <= 7.01)).toBe(true);
    expect(Math.min(...points.map(([, y]) => y))).toBeCloseTo(6, 0);
    expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(74, 0);
  });

  it('needle mode keeps north at the top and points the needle at the value', () => {
    show(90, { mode: 'needle' });
    expect(query('svg > g')?.getAttribute('transform')).toBe('rotate(0.00 150 150)');
    expect(labelAt('N').x).toBeCloseTo(150, 0);
    expect(labelAt('N').y).toBeLessThan(150);
    const xs = (query('polygon')?.getAttribute('points') ?? '').split(' ').map(p => Number(p.split(',')[0]));
    expect(Math.min(...xs)).toBeGreaterThan(150);
  });

  it('has one tick between compass points, and a tick every 10° between numerals', () => {
    const count = (): number => (query('.tick-mid')?.getAttribute('d')?.match(/M/g) ?? []).length;
    show(0);
    expect(count()).toBe(8);
    setInputs({ useNumbers: true });
    expect(count()).toBe(24);
  });

  it('hides the readout when showValue is false', () => {
    show(10, { showValue: false });
    expect(query('.value')).toBeNull();
    expect(query('.value-unit')).toBeNull();
    expect(query('.unit')).toBeNull();
  });

  it('shows the unit symbol of the reading', () => {
    setInputs({ reading: reading({ value: 10, unit: 'deg' }) });
    expect(query('.value')?.textContent?.trim()).toBe('10');
    expect(query('.value-unit')?.textContent?.trim()).toBe('deg');
  });

  it('wraps directions around north', () => {
    show(355);
    expect(query('.unit')?.textContent?.trim()).toBe('N');
  });

  it('hides the needle and the direction with no reading (null)', () => {
    show(90, { mode: 'needle' });
    show(null);
    expect(query('polygon')?.getAttribute('visibility')).toBe('hidden');
    expect(query('svg')?.getAttribute('aria-label')).not.toContain('E');

    show(180);
    expect(query('polygon')?.hasAttribute('visibility')).toBe(false);
  });

  it('colours the value by its zone, and not the needle', () => {
    setInputs({ reading: reading({ value: 10, state: States.Alarm }), color: 'blue' });
    expect([query('.value'), query('polygon')].map(part => part?.getAttribute('fill'))).toEqual(['var(--kip-zone-alarm-color)', 'blue']);
  });
});

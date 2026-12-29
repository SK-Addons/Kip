import { ComponentFixture, TestBed } from '@angular/core/testing';
import { formatNumber } from '../../../core/utils/number-format.util';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../../core/interfaces/signalk-interfaces';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import { BarGaugeComponent } from './bar-gauge.component';

describe('BarGaugeComponent', () => {
  let fixture: ComponentFixture<BarGaugeComponent>;

  const setInputs = (inputs: Record<string, unknown>): void => {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
  };
  const query = (selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);
  const queryAll = (selector: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(selector));
  const cssVar = (el: HTMLElement | null, name: string): string => el?.style.getPropertyValue(name).trim() ?? '';

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [BarGaugeComponent] }).compileComponents();
    fixture = TestBed.createComponent(BarGaugeComponent);
  });

  it('renders value and unit', () => {
    setInputs({ valueText: '62', unit: '%', value: 62 });
    expect(query('.value')?.textContent?.trim()).toBe('62');
    expect(query('.kip-unit')?.textContent?.trim()).toBe('%');
  });

  it('slides the fill to the value position on the scale', () => {
    setInputs({ value: 75, min: 50, max: 100 });
    expect(query('.fill')?.style.transform).toBe('translateX(-50%)');
    expect(query('.marker')).toBeNull();
  });

  it('clamps out-of-range values', () => {
    setInputs({ value: 140, min: 0, max: 100 });
    expect(query('.fill')?.style.transform).toBe('translateX(0%)');
  });

  it('moves a marker instead of a fill in needle mode', () => {
    setInputs({ value: 25, min: 0, max: 100, showNeedle: true });
    expect(query('.fill')).toBeNull();
    expect(query('.marker-layer')?.style.transform).toBe('translateX(25%)');
  });

  it('fills upward in vertical orientation', () => {
    setInputs({ orientation: 'vertical', value: 30, min: 0, max: 100 });
    expect(query('.tile')?.classList.contains('vertical')).toBe(true);
    expect(query('.fill')?.style.transform).toBe('translateY(70%)');
  });

  it('places zone segments along the scale, as thick as the zone width', () => {
    setInputs({ min: 0, max: 200, highlights: [{ from: 150, to: 200, color: 'red' }], zoneWidth: 15 });
    const zones = queryAll('.zone');
    expect(zones.length).toBe(1);
    expect(cssVar(zones[0], '--start')).toBe('75%');
    expect(cssVar(zones[0], '--size')).toBe('25%');
    expect(cssVar(query('.tile'), '--zone-size')).toBe('12px');
  });

  it('shows the given scale labels and marks only when ticks are enabled', () => {
    setInputs({ min: 0, max: 30, majorTicks: [0, 10, 20, 30], minorTicks: [5, 15, 25], labelTicks: [0, 10, 30] });
    expect(queryAll('.tick').length).toBe(0);
    expect(queryAll('.mark').length).toBe(0);
    setInputs({ showTicks: true });
    expect(queryAll('.tick').map(t => t.textContent?.trim())).toEqual(['0', '10', '30']);
    const pos = (sel: string) => queryAll(sel).map(m => parseFloat((m as HTMLElement).style.getPropertyValue('--pos')));
    expect(pos('.mark:not(.minor)')).toEqual([0, 100 / 3, 200 / 3, 100].map(v => expect.closeTo(v, 5)));
    expect(pos('.mark.minor')).toEqual([50 / 3, 50, 250 / 3].map(v => expect.closeTo(v, 5)));
  });

  it('empties the bar with no reading (null), rather than dropping it to the minimum', () => {
    setInputs({ value: 75, min: 50, max: 100 });
    setInputs({ value: null });
    expect(query('.fill')?.style.transform).toBe('translateX(-100%)');
    expect(query('.tile')?.hasAttribute('aria-valuenow')).toBe(false);
  });

  it('hides the marker with no reading (null), and shows it again on the next value', () => {
    setInputs({ value: 25, min: 0, max: 100, showNeedle: true });
    setInputs({ value: null });
    expect(query('.marker-layer')?.style.visibility).toBe('hidden');

    setInputs({ value: 40 });
    expect(query('.marker-layer')?.style.visibility).toBe('');
  });

  describe('with a reading', () => {
    const reading = (more: Partial<Reading<unknown>>): Reading<unknown> => ({ ...NO_READING, received: true, unit: 'V', state: States.Normal, ...more });

    it('shows its value, unit and zones, in the given colour', () => {
      setInputs({ reading: reading({ value: 7.5, zones: [{ state: States.Warn, lower: 10 }] }), min: 0, max: 15, decimals: 2, integers: 2, color: 'blue' });
      expect(query('.value')?.textContent).toBe(formatNumber(7.5, 2, { integers: 2 }));
      expect(query('.value')?.style.color).toBe('blue');
      expect(query('.kip-unit')?.textContent).toBe('V');
      expect(query('.fill')?.style.transform).toBe('translateX(-50%)');
      expect(queryAll('.zone')).toHaveLength(1);
      expect(query('.zone')?.style.background).toBe('var(--kip-zone-warn-color)');
      expect(parseFloat(cssVar(query('.zone'), '--start'))).toBeCloseTo(66.67, 1);
    });

    it('shows the given unit instead of the one of the reading', () => {
      setInputs({ reading: reading({ value: 20, unit: '°C' }), unit: 'C' });
      expect(query('.kip-unit')?.textContent).toBe('C');
    });

    it('blocks the number and the bar at the ends of the scale, in the zone colour of the true value', () => {
      setInputs({ reading: reading({ value: 16, state: States.Alarm }), min: 0, max: 15, decimals: 0 });
      expect(query('.value')?.textContent).toBe('15');
      expect(query('.value')?.style.color).toBe('var(--kip-zone-alarm-color)');
      expect(query('.fill')?.style.transform).toBe('translateX(0%)');
      expect(query('.tile')?.getAttribute('aria-valuenow')).toBe('15');
    });

    it('shows -- over an empty bar with no value, and a text over an empty bar', () => {
      setInputs({ reading: reading({ value: null }) });
      expect(query('.value')?.textContent).toBe('--');
      expect(query('.fill')?.style.transform).toBe('translateX(-100%)');
      setInputs({ reading: reading({ value: '0:03', unit: '' }) });
      expect(query('.value')?.textContent).toBe('0:03');
      expect(query('.fill')?.style.transform).toBe('translateX(-100%)');
    });

    it('is under the stale mask while the reading is stale', () => {
      setInputs({ reading: reading({ value: 7, staleness: { stale: true, since: new Date(), lastValue: 7 } }) });
      expect(fixture.nativeElement.classList.contains('kip-stale-mask')).toBe(true);
      setInputs({ reading: reading({ value: 8 }) });
      expect(fixture.nativeElement.classList.contains('kip-stale-mask')).toBe(false);
    });
  });
});

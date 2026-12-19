import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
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
});

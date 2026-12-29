import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../../core/utils/number-format.util';
import { NO_READING, type Reading } from '../../../core/widget/widget-reading';
import { WidgetValueComponent } from './widget-value.component';

const reading = (more: Partial<Reading<unknown>>): Reading<unknown> => ({ ...NO_READING, received: true, unit: 'V', state: States.Normal, ...more });

describe('WidgetValueComponent', () => {
  let fixture: ComponentFixture<WidgetValueComponent>;
  const element = (): HTMLElement => fixture.nativeElement;

  const show = (value: Partial<Reading<unknown>>, inputs: Record<string, unknown> = {}): void => {
    fixture.componentRef.setInput('reading', reading(value));
    Object.entries(inputs).forEach(([key, input]) => fixture.componentRef.setInput(key, input));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(WidgetValueComponent);
  });

  it('shows the value with its decimals and integer digits, and its unit in the symbol style', () => {
    show({ value: 12.345 }, { decimals: 2, integers: 3 });
    expect(element().textContent?.trim()).toBe(`${formatNumber(12.35, 2, { integers: 3 })}V`);
    expect(element().querySelector('.kip-unit')?.textContent).toBe('V');
  });

  it('shows a power in kW from 1000 W up, and the sign of a value that goes both ways', () => {
    show({ value: 1240, unit: 'W' }, { power: true, decimals: 0 });
    expect(element().textContent?.trim()).toBe(`${formatNumber(1.24, 2)}kW`);
    show({ value: 240, unit: 'W' });
    expect(element().textContent?.trim()).toBe('240W');
    show({ value: null, unit: 'W' });
    expect(element().textContent?.trim()).toBe('--W');
    show({ value: 18, unit: 'A' }, { power: false, signed: true });
    expect(element().textContent?.trim()).toBe('+18A');
  });

  it('raises a degree sign, and leaves a plain unit as the text', () => {
    show({ value: 40, unit: '°' }, { decimals: 0 });
    expect(element().querySelector('.kip-degree')?.textContent).toBe('°');
    show({ value: 40, unit: 'W' }, { plainUnit: true });
    expect(element().querySelector('.kip-unit, .kip-degree')).toBeNull();
    expect(element().querySelector('.plain-unit')?.textContent).toBe('W');
  });

  it('shows -- with no value, and a text as it is', () => {
    show({ value: null });
    expect(element().textContent?.trim()).toBe('--V');
    show({ value: 'Bulk', unit: '' });
    expect(element().textContent?.trim()).toBe('Bulk');
  });

  it('takes the colour of its zone, and none in a normal one', () => {
    show({ value: 16, state: States.Alarm });
    expect(element().style.color).toBe('var(--kip-zone-alarm-color)');
    show({ value: 12, state: States.Normal });
    expect(element().style.color).toBe('');
    show({ value: 16, state: null });
    expect(element().style.color).toBe('');
  });

  it('is under the stale mask while the reading is stale', () => {
    show({ value: 12, staleness: { stale: true, since: new Date(), lastValue: 12 } });
    expect(element().classList.contains('kip-stale-mask')).toBe(true);
    show({ value: 13 });
    expect(element().classList.contains('kip-stale-mask')).toBe(false);
  });
});

import { signal } from '@angular/core';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../core/interfaces/signalk-interfaces';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { NO_READING, type Reading } from '../../widget-kit/runtime/widget-reading';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetSimpleLinearComponent } from './widget-simple-linear.component';
import * as config from './widget-simple-linear.config';

describe('WidgetSimpleLinearComponent', () => {
  let fixture: ComponentFixture<WidgetSimpleLinearComponent>;
  const reading = signal<Reading>(NO_READING);
  const options = signal(resolvedConfig(config, {}));

  const query = (selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);
  const show = (more: Partial<Reading>): void => {
    reading.set({ ...NO_READING, received: true, unit: 'V', state: States.Normal, ...more });
    fixture.detectChanges();
  };

  beforeEach(() => {
    reading.set(NO_READING);
    options.set(resolvedConfig(config, { color: 'blue' }));
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: { reading: () => reading } },
        { provide: WidgetRuntimeDirective, useValue: { options } }
      ]
    });
    fixture = TestBed.createComponent(WidgetSimpleLinearComponent);
    fixture.componentRef.setInput('id', 'simple-linear-1');
    fixture.componentRef.setInput('type', 'widget-simple-linear');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  it('draws nothing before the first data, then -- when the path has no value', () => {
    expect(query('bar-gauge')).toBeNull();
    show({ value: null });
    expect(query('.value')?.textContent).toBe('--');
  });

  it('shows the value as the options say, in the widget colour', () => {
    options.set(resolvedConfig(config, { color: 'blue', numInt: 3, numDecimal: 1, displayScale: { lower: 10, upper: 20, type: 'linear' } }));
    show({ value: 12.5 });
    expect(query('.value')?.textContent).toBe(formatNumber(12.5, 1, { integers: 3 }));
    expect(query('.value')?.style.color).toBe('var(--kip-blue-color)');
    expect(query('widget-title')?.style.color).toBe('var(--kip-blue-dim-color)');
    expect(query('.fill')?.style.transform).toBe('translateX(-75%)');
  });

  it('blocks at the end of the scale, in the zone colour, over the zones', () => {
    show({ value: 16, state: States.Alarm, zones: [{ state: States.Alarm, lower: 14 }] });
    expect(query('.value')?.textContent).toBe(formatNumber(15, 2));
    expect(query('.value')?.style.color).toBe('var(--kip-zone-alarm-color)');
    expect(query('.zone')?.style.background).toBe('var(--kip-zone-alarm-color)');
  });

  it.each([['°C', 'C'], ['kn', 'k'], ['%', '%']])('shortens the unit %s to %s with First Letter Only', (unit, short) => {
    show({ value: 5, unit });
    expect(query('.kip-unit')?.textContent).toBe(unit);
    options.set(resolvedConfig(config, { gauge: { type: 'simpleLinear', unitLabelFormat: 'abr' } }));
    fixture.detectChanges();
    expect(query('.kip-unit')?.textContent).toBe(short);
  });
});

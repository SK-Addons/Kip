import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import type { Reading } from '../../widget-kit/runtime/widget-reading';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetLinearComponent } from './widget-linear.component';
import * as config from './widget-linear.config';

describe('WidgetLinearComponent', () => {
  let fixture: ComponentFixture<WidgetLinearComponent>;
  let data: FakeWidgetData;
  const options = signal<WidgetConfig>({});
  const query = (selector: string): Element | null => fixture.nativeElement.querySelector(selector);

  const configure = (more: WidgetConfig): void => {
    options.set(resolvedConfig(config, more) as WidgetConfig);
    fixture.detectChanges();
  };
  const show = (reading: Partial<Reading<unknown>>): void => {
    data.setReading('gaugePath', { state: States.Normal, ...reading });
    fixture.detectChanges();
  };

  beforeEach(() => {
    data = new FakeWidgetData({});
    options.set(resolvedConfig(config, { color: 'blue' }) as WidgetConfig);
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: data },
        { provide: WidgetRuntimeDirective, useValue: { options } }
      ]
    });
    fixture = TestBed.createComponent(WidgetLinearComponent);
    fixture.componentRef.setInput('id', 'linear-1');
    fixture.componentRef.setInput('type', 'widget-gauge-ng-linear');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  it('draws nothing before the first data, then an empty gauge while the path has no value', () => {
    expect(query('bar-gauge')).toBeNull();
    show({ value: null });
    expect(query('.value')?.textContent).toBe('--');
  });

  it('shows the value, scale and zones as the options say', () => {
    configure({ color: 'blue', numInt: 3, numDecimal: 1, displayScale: { lower: 0, upper: 20, type: 'linear' }, gauge: { type: 'ngLinear', subType: 'horizontal' } });
    show({ value: 5, unit: 'V', zones: [{ state: States.Alarm, lower: 15 }] });
    expect(query('.value')?.textContent).toBe(formatNumber(5, 1, { integers: 3 }));
    expect(query('.kip-unit')?.textContent).toBe('V');
    expect((query('widget-title') as HTMLElement).style.color).toBe('var(--kip-blue-dim-color)');
    expect((query('.fill') as HTMLElement).style.background).toBe('var(--kip-blue-color)');
    expect(fixture.nativeElement.querySelectorAll('.zone')).toHaveLength(1);
    expect(query('.tile')?.classList.contains('vertical')).toBe(false);
  });

  it('blocks at the end of the scale, in the zone colour', () => {
    show({ value: 130, state: States.Alarm });
    expect(query('.value')?.textContent).toBe(formatNumber(100, 0));
    expect((query('.value') as HTMLElement).style.color).toBe('var(--kip-zone-alarm-color)');
  });
});

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../core/interfaces/signalk-interfaces';
import { By } from '@angular/platform-browser';
import { GaugeSteelComponent } from './gauge-steel/gauge-steel.component';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import type { Reading } from '../../widget-kit/runtime/widget-reading';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetSteelGaugeComponent } from './widget-gauge-steel.component';
import * as config from './widget-gauge-steel.config';

describe('WidgetSteelGaugeComponent', () => {
  let fixture: ComponentFixture<WidgetSteelGaugeComponent>;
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
    fixture = TestBed.createComponent(WidgetSteelGaugeComponent);
    fixture.componentRef.setInput('id', 'gauge-steel-1');
    fixture.componentRef.setInput('type', 'widget-gauge-steel');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  const gauge = (): GaugeSteelComponent => fixture.debugElement.query(By.directive(GaugeSteelComponent)).componentInstance;

  it('keeps the value within the scale, and is at its start with no value', () => {
    configure({ displayScale: { lower: 10, upper: 20, type: 'linear' } });
    expect(gauge().value()).toBe(10);
    show({ value: 12 });
    expect(gauge().value()).toBe(12);
    show({ value: 25 });
    expect(gauge().value()).toBe(20);
    show({ value: null });
    expect(gauge().value()).toBe(10);
  });

  it('gives the gauge the same zones from one value to the next', () => {
    const zones = [{ state: States.Alarm, lower: 15 }];
    show({ value: 1, zones });
    show({ value: 2, zones });
    expect(gauge().zones()).toBe(zones);
  });

  it('shows the symbol of the unit', () => {
    show({ value: 5, unit: 'kn' });
    expect(gauge().units()).toBe('kn');
  });

  it('is under the stale mask, with its last value, while stale', () => {
    show({ value: 12, staleness: { stale: true, since: null, lastValue: 12 } });
    expect(query('.wrapper')?.classList.contains('kip-stale-mask')).toBe(true);
    expect(gauge().value()).toBe(12);
  });
});

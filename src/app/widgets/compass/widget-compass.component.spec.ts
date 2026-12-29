import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../core/interfaces/signalk-interfaces';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import type { Reading } from '../../widget-kit/runtime/widget-reading';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetCompassComponent } from './widget-compass.component';
import * as config from './widget-compass.config';

describe('WidgetCompassComponent', () => {
  let fixture: ComponentFixture<WidgetCompassComponent>;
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
    fixture = TestBed.createComponent(WidgetCompassComponent);
    fixture.componentRef.setInput('id', 'compass-1');
    fixture.componentRef.setInput('type', 'widget-gauge-ng-compass');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  const configurePath = (path: string): void => configure({
    color: 'blue', paths: { gaugePath: { path, source: 'default', sampleTime: 500 } }, gauge: { type: 'ngCompass', subType: 'baseplateCompass', showValueBox: true }
  } as unknown as WidgetConfig);

  it('draws nothing before the first data, then -- while the path has no value', () => {
    configurePath('self.navigation.headingTrue');
    expect(query('svg-compass-dial')).toBeNull();
    show({ value: null, unit: '°' });
    expect(query('.value')?.textContent).toBe('--');
  });

  it('colours the value by zone state, and leaves the unit symbol alone', () => {
    configurePath('self.navigation.headingTrue');
    show({ value: 214, unit: '°' });
    expect(query('.value')?.getAttribute('fill')).toBe('var(--kip-blue-color)');
    show({ value: 214, unit: '°', state: States.Alarm });
    expect(query('.value')?.getAttribute('fill')).toBe('var(--kip-zone-alarm-color)');
    expect(query('.value-unit')?.getAttribute('fill')).toBeNull();
  });

  it.each([
    ['self.environment.wind.angleApparent', -30, '330'],
    ['self.environment.wind.angleApparent', 30, '30'],
    ['self.navigation.headingTrue', 400, '360']
  ])('shows %s at %s as %s', (path, value, text) => {
    configurePath(path);
    show({ value, unit: '°' });
    expect(query('.value')?.textContent).toBe(text);
  });
});

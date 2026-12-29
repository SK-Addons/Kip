import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../core/utils/number-format.util';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import type { Reading } from '../../core/widget/widget-reading';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetGaugeNgRadialComponent } from './widget-gauge-ng-radial.component';
import * as config from './widget-gauge-ng-radial.config';

describe('WidgetGaugeNgRadialComponent', () => {
  let fixture: ComponentFixture<WidgetGaugeNgRadialComponent>;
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
    fixture = TestBed.createComponent(WidgetGaugeNgRadialComponent);
    fixture.componentRef.setInput('id', 'gauge-ng-radial-1');
    fixture.componentRef.setInput('type', 'widget-gauge-ng-radial');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  /** Colours of the bar, the needle and the value, as drawn. */
  const colors = () => [
    query('.bar')?.getAttribute('fill'),
    query('.needle-shape')?.getAttribute('fill') ?? query('.needle')?.getAttribute('stroke'),
    query('.value')?.getAttribute('fill')
  ];
  const BLUE = 'var(--kip-blue-color)';
  const ALARM = 'var(--kip-zone-alarm-color)';

  describe.each(['measuring', 'capacity'])('%s', subType => {
    it.each(['cursor', 'floating', 'pointer'])('draws the bar, %s needle and value in the widget colour, or the one of the zone', needleStyle => {
      configure({ color: 'blue', gauge: { type: 'ngRadial', subType, needleStyle, enableNeedle: true, enableProgressbar: true } as WidgetConfig['gauge'] });
      show({ value: 40 });
      expect(colors()).toEqual([BLUE, BLUE, BLUE]);
      show({ value: 40, state: States.Alarm });
      expect(colors()).toEqual([ALARM, ALARM, ALARM]);
    });
  });

  it('draws nothing before the first data, then no needle while the path has no value', () => {
    expect(query('svg-dial-gauge')).toBeNull();
    show({ value: null });
    expect(query('.value')?.textContent).toBe('--');
  });

  it('shows the zones on its scale and blocks at its end; a capacity gauge has no zones', () => {
    const zones = [{ state: States.Alarm, lower: 15 }];
    const displayScale = { lower: 0, upper: 20, type: 'linear' } as WidgetConfig['displayScale'];
    configure({ displayScale, numDecimal: 1, gauge: { type: 'ngRadial', subType: 'measuring' } });
    show({ value: 25, unit: 'V', zones });
    expect(query('.value')?.textContent).toBe(formatNumber(20, 1));
    expect(query('.value-unit')?.textContent?.trim()).toBe('V');
    expect(query('.zone')?.getAttribute('fill')).toBe(ALARM);
    configure({ displayScale, gauge: { type: 'ngRadial', subType: 'capacity' } });
    expect(query('.zone')).toBeNull();
  });
});

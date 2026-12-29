import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import type { Reading } from '../../widget-kit/runtime/widget-reading';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetPositionComponent } from './widget-position.component';
import * as config from './widget-position.config';

describe('WidgetPositionComponent', () => {
  let fixture: ComponentFixture<WidgetPositionComponent>;
  let data: FakeWidgetData;
  const options = signal(resolvedConfig(config, {}));
  const lines = (): string[] => [...fixture.nativeElement.querySelectorAll('widget-fit-text .line')].map(line => line.textContent.trim());

  beforeEach(() => {
    options.set(resolvedConfig(config, {}));
    data = new FakeWidgetData({});
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: data },
        { provide: WidgetRuntimeDirective, useValue: { options } }
      ]
    });
    fixture = TestBed.createComponent(WidgetPositionComponent);
    fixture.componentRef.setInput('id', 'position-1');
    fixture.componentRef.setInput('type', 'widget-position');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  const show = (latitude: Partial<Reading<unknown>>, longitude: Partial<Reading<unknown>>): void => {
    data.setReading('latPath', latitude);
    data.setReading('longPath', longitude);
    fixture.detectChanges();
  };
  const masked = (): boolean => fixture.nativeElement.querySelector('widget-fit-text').classList.contains('kip-stale-mask');

  it('shows the latitude over the longitude, as their unit writes them', () => {
    expect(lines()).toEqual(['--', '--']);
    show({ value: "48° 51.4' N" }, { value: "2° 21.1' E" });
    expect(lines()).toEqual(["48° 51.4' N", "2° 21.1' E"]);
  });

  it('writes decimal degrees as the browser does', () => {
    show({ value: 48.8566, unit: '°' }, { value: -2.3522, unit: '°' });
    expect(lines()).toEqual([`${formatNumber(48.8566, 7)}°`, `${formatNumber(-2.3522, 6)}°`]);
  });

  it('is masked as a whole, with its last values, once one of them is stale', () => {
    show({ value: 'lat' }, { value: 'long' });
    expect(masked()).toBe(false);
    show({ value: 'lat', staleness: { stale: true, since: null, lastValue: 'lat' } }, { value: 'long' });
    expect(masked()).toBe(true);
    expect(lines()).toEqual(['lat', 'long']);
  });
});

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetDatetimeComponent } from './widget-datetime.component';
import * as config from './widget-datetime.config';

describe('WidgetDatetimeComponent', () => {
  let fixture: ComponentFixture<WidgetDatetimeComponent>;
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
    fixture = TestBed.createComponent(WidgetDatetimeComponent);
    fixture.componentRef.setInput('id', 'datetime-1');
    fixture.componentRef.setInput('type', 'widget-datetime');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  const show = (value: unknown): string => {
    data.setReading('gaugePath', { value });
    fixture.detectChanges();
    return lines().join(' ');
  };

  it('shows the date and time in the format and time zone of the options', () => {
    options.set(resolvedConfig(config, { dateFormat: 'yyyy-MM-dd HH:mm', dateTimezone: 'Etc/UTC' }));
    expect(show('2026-03-04T05:06:07Z')).toBe('2026-03-04 05:06');
  });

  it.each([[null], ['not a date']])('shows -- for %s', value => {
    expect(show(value)).toBe('--');
  });

  it('masks its last value while stale, where no card does it', () => {
    data.setReading('gaugePath', { value: '2026-03-04T05:06:07Z', staleness: { stale: true, since: null, lastValue: '2026-03-04T05:06:07Z' } });
    fixture.detectChanges();

    const masked = fixture.nativeElement.querySelector('.kip-stale-mask');
    expect(masked).not.toBeNull();
    expect(masked.textContent).not.toContain('--');
  });
});

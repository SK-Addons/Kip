import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetTextComponent } from './widget-text.component';
import * as config from './widget-text.config';

describe('WidgetTextComponent', () => {
  let fixture: ComponentFixture<WidgetTextComponent>;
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
    fixture = TestBed.createComponent(WidgetTextComponent);
    fixture.componentRef.setInput('id', 'text-1');
    fixture.componentRef.setInput('type', 'widget-text');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  it.each([['sailing', 'sailing'], [true, 'true'], [0, '0'], [null, '--']])('shows %s as %s', (value, text) => {
    expect(lines().join(' ')).toBe('--');
    data.setReading('stringPath', { value });
    fixture.detectChanges();

    expect(lines().join(' ')).toBe(text);
  });

  it('masks its last value while stale, where no card does it', () => {
    data.setReading('stringPath', { value: 'sailing', staleness: { stale: true, since: null, lastValue: 'sailing' } });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.kip-stale-mask').textContent).toContain('sailing');
  });
});

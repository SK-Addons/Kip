import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkMetadata } from '../../core/interfaces/signalk-interfaces';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import type { Reading } from '../../widget-kit/runtime/widget-reading';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetMultiStateSwitchComponent } from './widget-multi-state-switch.component';
import * as config from './widget-multi-state-switch.config';

describe('WidgetMultiStateSwitchComponent', () => {
  let fixture: ComponentFixture<WidgetMultiStateSwitchComponent>;
  let data: FakeWidgetData;
  const putRequest = vi.fn();
  const PATH = 'self.inverter.mode';

  const show = (reading: Partial<Reading<unknown>>): void => {
    data.setReading('controlPath', reading);
    fixture.detectChanges();
  };
  const options = (): HTMLElement[] => [...fixture.nativeElement.querySelectorAll('[role=radio]')];
  const selected = () => options().filter(option => option.getAttribute('aria-checked') === 'true')
    .map(option => option.querySelector('.option-label')?.textContent);

  beforeEach(() => {
    putRequest.mockReset();
    data = new FakeWidgetData({});
    const meta = signal({
      supportsPut: true, possibleValues: [{ value: 3, title: 'On' }, { value: 4, title: 'Off', isOn: false }, { value: 1, title: 'Charger only' }]
    } as unknown as ISkMetadata);
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: Object.assign(data, { metaOf: () => meta }) },
        { provide: WidgetRuntimeDirective, useValue: { options: signal(resolvedConfig(config, { paths: { controlPath: { path: PATH, source: 'default', sampleTime: 500 } } })) } },
        { provide: SignalkRequestsService, useValue: { putRequest } }
      ]
    });
    fixture = TestBed.createComponent(WidgetMultiStateSwitchComponent);
    fixture.componentRef.setInput('id', 'mode-1');
    fixture.componentRef.setInput('type', 'widget-multi-state-switch');
    fixture.componentRef.setInput('theme', {});
    fixture.detectChanges();
  });

  it('selects the current state, whatever its type, and none without a value', () => {
    expect(selected()).toEqual([]);
    show({ value: 3 });
    expect(selected()).toEqual(['On']);
    show({ value: '4' });
    expect(selected()).toEqual(['Off']);
    show({ value: null });
    expect(selected()).toEqual([]);
  });

  it('keeps the last state selected while stale', () => {
    show({ value: 3, staleness: { stale: true, since: null, lastValue: 3 } });
    expect(selected()).toEqual(['On']);
  });

  it('asks for the state the user selects', () => {
    options()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(putRequest).toHaveBeenCalledWith(PATH, 1, 'mode-1', 'Multi-State Switch Mode Switch');
  });
});

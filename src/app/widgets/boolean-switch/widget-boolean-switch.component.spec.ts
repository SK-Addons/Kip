import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/theme/theme.service';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { WidgetBooleanSwitchComponent } from './widget-boolean-switch.component';
import { DEFAULT_CONFIG } from './widget-boolean-switch.config';

describe('WidgetBooleanSwitchComponent', () => {
  const create = (config: Partial<IWidgetSvcConfig>) => {
    const putRequest = vi.fn();
    const options = signal({
      ...DEFAULT_CONFIG,
      displayName: 'Cabin',
      paths: [{ pathID: 'a', path: 'self.light.state' }, { pathID: 'b', path: 'self.pump.state' }],
      multiChildCtrls: [
        { ctrlLabel: 'Light', type: '1', pathID: 'a', color: 'blue', isNumeric: false, value: false },
        { ctrlLabel: 'Pump', type: '1', pathID: 'b', color: 'blue', isNumeric: true, value: false }
      ],
      ...config
    } as IWidgetSvcConfig);
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: SignalkRequestsService, useValue: { putRequest } }
      ]
    });
    const fixture = TestBed.createComponent(WidgetBooleanSwitchComponent);
    fixture.componentRef.setInput('id', 'switch-1');
    fixture.componentRef.setInput('type', 'widget-boolean-switch');
    fixture.componentRef.setInput('theme', {} as ITheme);
    fixture.detectChanges();
    const operate = () => fixture.nativeElement.querySelectorAll('[role=switch]')
      .forEach((control: HTMLElement) => control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
    return { putRequest, operate };
  };

  it('asks for the command of each control, in the name of the widget', () => {
    const { putRequest, operate } = create({});

    operate();

    expect(putRequest.mock.calls).toEqual([
      ['self.light.state', true, 'switch-1', 'Toggle Widget Cabin'],
      ['self.pump.state', 1, 'switch-1', 'Toggle Widget Cabin']
    ]);
  });

  it('sends nothing when its commands are turned off', () => {
    const { putRequest, operate } = create({ putEnable: false });

    operate();

    expect(putRequest).not.toHaveBeenCalled();
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { type PathUpdateCallback, WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { FRESH_STALENESS, type IPathStaleness, type IPathUpdate } from '../../core/data/data.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { WidgetBooleanSwitchComponent } from './widget-boolean-switch.component';
import { DEFAULT_CONFIG, type SwitchPanelConfig } from './widget-boolean-switch.config';

describe('WidgetBooleanSwitchComponent', () => {
  const create = (config: Partial<WidgetConfig>) => {
    const putRequest = vi.fn();
    const callbacks = new Map<string, PathUpdateCallback>();
    const options = signal({
      ...DEFAULT_CONFIG,
      title: 'Cabin',
      controls: [
        { id: 'a', label: 'Light', type: 'toggle', color: 'blue', numeric: false, path: { path: 'self.light.state', source: 'default', sampleTime: 500 } },
        { id: 'b', label: 'Pump', type: 'toggle', color: 'blue', numeric: true, path: { path: 'self.pump.state', source: 'default', sampleTime: 500 } }
      ],
      ...config
    } as SwitchPanelConfig);
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetDataDirective, useValue: { observe: (id: string, next: PathUpdateCallback) => callbacks.set(id, next) } },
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
    const receive = (id: string, value: unknown, staleness: IPathStaleness = FRESH_STALENESS) => {
      callbacks.get(id)!({ data: { value, timestamp: null }, state: States.Normal, staleness } as IPathUpdate, '');
      fixture.detectChanges();
    };
    /** On, off, or null for a control without a reading. */
    const readings = () => [...fixture.nativeElement.querySelectorAll('[role=switch]') as NodeListOf<HTMLElement>]
      .map(control => control.classList.contains('no-reading') ? null : control.getAttribute('aria-checked') === 'true');
    const masked = () => [...fixture.nativeElement.querySelectorAll('boolean-control') as NodeListOf<HTMLElement>]
      .map(control => !!control.querySelector('.kip-stale-mask'));
    return { putRequest, operate, receive, readings, masked };
  };

  it('asks for the command of each control, in the name of the widget', () => {
    const { putRequest, operate } = create({});

    operate();

    expect(putRequest.mock.calls).toEqual([
      ['self.light.state', true, 'switch-1', 'Toggle Widget Cabin'],
      ['self.pump.state', 1, 'switch-1', 'Toggle Widget Cabin']
    ]);
  });

  it('shows the reading of the path of each control', () => {
    const { receive, readings } = create({});

    receive('a', true);
    receive('b', 1);
    expect(readings()).toEqual([true, true]);

    receive('a', null);
    receive('b', 7); // neither on nor off
    expect(readings()).toEqual([null, true]);
  });

  it('shows no reading for a path known only by its metadata', () => {
    const { receive, readings } = create({});

    receive('a', undefined);
    receive('b', undefined);

    expect(readings()).toEqual([null, null]);
  });

  it('keeps the last state of a stale control under a mask, and asks for its opposite', () => {
    const { putRequest, operate, receive, readings, masked } = create({});
    receive('a', true);
    receive('b', 1);

    receive('a', null, { stale: true, since: null, lastValue: true });
    expect(readings()).toEqual([true, true]);
    expect(masked()).toEqual([true, false]);

    operate();
    expect(putRequest.mock.calls.map(([path, value]) => [path, value])).toEqual([['self.light.state', false], ['self.pump.state', 0]]);

    receive('a', false);
    expect(readings()).toEqual([false, true]);
    expect(masked()).toEqual([false, false]);
  });

  it('sends nothing when its commands are turned off', () => {
    const { putRequest, operate } = create({ putEnable: false });

    operate();

    expect(putRequest).not.toHaveBeenCalled();
  });
});

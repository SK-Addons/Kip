import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundService } from '../../core/platform/sound.service';
import { SignalkRequestsService, type skRequest } from '../../core/signalk/signalk-requests.service';
import type { ITheme } from '../../core/theme/theme.service';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRacerTimerComponent } from './widget-racer-timer.component';
import * as config from './widget-racer-timer.config';

const START = '2026-06-01T12:00:00Z';

describe('WidgetRacerTimerComponent', () => {
  let fixture: ComponentFixture<WidgetRacerTimerComponent>;
  let data: FakeWidgetData;
  let results: Subject<Partial<skRequest>>;
  const beep = vi.fn();
  const putRequest = vi.fn();
  const theme = { contrast: 'white', zoneAlarm: 'red', zoneWarn: 'orange', zoneAlert: 'yellow' } as ITheme;

  const show = (key: string, value: unknown, stale = false): void => {
    data.setReading(key, { value, ...(stale && { staleness: { stale, since: null, lastValue: value } }) });
    fixture.detectChanges();
  };
  const element = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
  const time = () => element('.fit')?.textContent;
  const isMasked = () => element('.fit')?.classList.contains('kip-stale-mask');
  const keys = () => [...fixture.nativeElement.querySelectorAll('.key:not(.key-mode)')].map((key: HTMLElement) => key.textContent?.trim());
  const press = (selector: string) => {
    element(selector)?.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    beep.mockReset();
    putRequest.mockReset();
    results = new Subject();
    data = new FakeWidgetData({});
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: data },
        { provide: WidgetRuntimeDirective, useValue: { options: signal<WidgetConfig>(resolvedConfig(config, {})) } },
        { provide: SignalkRequestsService, useValue: { putRequest, subscribeRequest: () => results } },
        { provide: SoundService, useValue: { beep } }
      ]
    });
    fixture = TestBed.createComponent(WidgetRacerTimerComponent);
    fixture.componentRef.setInput('id', 'timer-1');
    fixture.componentRef.setInput('type', 'widget-racer-timer');
    fixture.componentRef.setInput('theme', theme);
    fixture.detectChanges();
  });

  it('shows the time to start and the keys that start it, at rest, however old they are', () => {
    show('ttsPath', 300);
    show('startTimePath', null);
    expect([time(), isMasked()]).toEqual(['5:00', false]);
    expect(keys()).toEqual(['Start', '−1m', '+1m']);

    show('ttsPath', 300, true);
    expect([time(), isMasked()]).toEqual(['5:00', false]);
    expect(data.usedReadings()).toEqual([]);
    expect(beep).not.toHaveBeenCalled();
  });

  it('keeps counting, beeping and its keys while the start time gets old', () => {
    show('startTimePath', START);
    show('ttsPath', 121);
    expect(keys()).toEqual(['Sync', 'Reset']);

    show('startTimePath', START, true);
    show('ttsPath', 120);

    expect([time(), isMasked()]).toEqual(['2:00', false]);
    expect(keys()).toEqual(['Sync', 'Reset']);
    expect(beep).toHaveBeenCalledTimes(1);
    expect(data.usedReadings()).toEqual(['ttsPath']);
  });

  it('keeps the last time under its mask, without a beep, when a running countdown stops coming', () => {
    show('startTimePath', START);
    show('ttsPath', 61);
    beep.mockReset();

    show('ttsPath', 60, true);

    expect([time(), isMasked()]).toEqual(['1:00', true]);
    expect(beep).not.toHaveBeenCalled();
  });

  it('says that the boat is over the line at the start, with a live distance only', () => {
    show('startTimePath', START);
    show('ttsPath', 0);
    show('dtsPath', -3);
    expect(element('.pill-ocs')).not.toBeNull();

    // The time stays at 0 after the start: it is not old.
    show('ttsPath', 0, true);
    expect([element('.pill-ocs') !== null, isMasked()]).toEqual([true, false]);

    show('dtsPath', -3, true);
    expect(element('.pill-ocs')).toBeNull();
  });

  it('does not take the user out of a view when the time at rest gets old', () => {
    show('startTimePath', START);
    show('ttsPath', 0);
    press('.key-mode');
    const view = keys();
    expect(view).not.toEqual(['Sync', 'Reset']);

    show('ttsPath', 0, true);
    expect(keys()).toEqual(view);
  });

  it('goes back to the start keys on a reset, at once', () => {
    show('startTimePath', START);
    show('ttsPath', 100);

    element('[title="Stop and reset the timer"]')?.click();
    fixture.detectChanges();

    expect(putRequest).toHaveBeenCalledWith('navigation.racing.setStartTime', { command: 'reset' }, 'timer-1', expect.any(String));
    expect(keys()).toEqual(['Start', '−1m', '+1m']);
  });

  it('takes the start time back when the server refuses a reset', () => {
    show('startTimePath', START);
    show('ttsPath', 100);
    element('[title="Stop and reset the timer"]')?.click();

    results.next({ widgetUUID: 'timer-1', statusCode: 409 });
    show('ttsPath', 99);

    expect(keys()).toEqual(['Sync', 'Reset']);
  });

  it('stays silent when it opens after the start, and beeps at the start', () => {
    show('startTimePath', START);
    show('ttsPath', 0);
    expect(beep).not.toHaveBeenCalled();

    show('ttsPath', 1);
    beep.mockReset();
    show('ttsPath', 0);
    expect(beep).toHaveBeenCalledExactlyOnceWith(500, 1000);
  });

  it('keeps the start keys when the time comes to 0 without a start time', () => {
    show('ttsPath', 300);
    show('ttsPath', 0);
    expect(keys()).toEqual(['Start', '−1m', '+1m']);
  });

  it('goes back to the start keys when the timer is stopped elsewhere', () => {
    show('startTimePath', START);
    show('ttsPath', 100);
    expect(keys()).toEqual(['Sync', 'Reset']);

    show('startTimePath', null);
    expect(keys()).toEqual(['Start', '−1m', '+1m']);
  });
});

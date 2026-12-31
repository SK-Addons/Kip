import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../core/config/config.service';
import { AisProcessingService } from '../../../core/data/ais-processing.service';
import { NotificationsService, type INotification, type TAlarmSound } from '../../../core/notifications/notifications.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { changeNotificationConfig, fakeConfigService, type IFakeConfigService } from '../../../../test-helpers/config.test-helper';
import { fakeNotification } from '../../../../test-helpers/notification.test-helper';
import { MenuAlertsComponent } from './menu-alerts.component';

describe('MenuAlertsComponent', () => {
  let fixture: ComponentFixture<MenuAlertsComponent>;
  let config: IFakeConfigService;
  const shown = signal<INotification[]>([]);
  const alarmSound = signal<TAlarmSound>('on');
  const emergencyMuted = signal(false);
  const close = vi.fn();

  beforeEach(() => {
    config = fakeConfigService();
    alarmSound.set('on');
    emergencyMuted.set(false);
    shown.set([
      fakeNotification({ path: 'notifications.old', since: '2026-01-01T00:00:00.000Z', value: { state: 'warn', message: 'old' } }),
      fakeNotification({ path: 'notifications.new', since: '2026-01-01T01:00:00.000Z', value: { state: 'alarm', message: 'new' } })
    ]);
    close.mockClear();
    TestBed.overrideProvider(NotificationsService, { useValue: {
      shown, receivedEmergencies: signal([]), emergencyMuted, alarmSound, snoozeLeft: signal(252), setAlarmSound: (sound: TAlarmSound) => alarmSound.set(sound)
    } });
    TestBed.overrideProvider(AisProcessingService, { useValue: { targets: signal([]), ownShip: signal({}) } });
    TestBed.configureTestingModule({ providers: [
      { provide: ConfigService, useValue: config },
      { provide: SidebarsService, useValue: { close, phoneUpright: signal(false) } }
    ] });
    fixture = TestBed.createComponent(MenuAlertsComponent);
    fixture.componentRef.setInput('shown', true);
    fixture.detectChanges();
  });

  const all = <T extends HTMLElement>(selector: string): T[] => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<T>(selector));
  const titles = () => all('.title').map(title => title.textContent!.trim());
  const labels = () => all('.key .mdc-button__label').map(label => label.textContent!.trim());
  const press = (element: HTMLElement) => {
    element.click();
    fixture.detectChanges();
  };

  it('sorts by severity at first, and remembers the sort and the width while it is closed', () => {
    expect(titles()).toEqual(['new', 'old']);
    press(all('mat-button-toggle button')[1]);
    expect(titles()).toEqual(['old', 'new']);
    press(all('.details')[0]);

    fixture.componentRef.setInput('shown', false);
    fixture.detectChanges();
    expect(all('notification-list')).toEqual([]);
    fixture.componentRef.setInput('shown', true);
    fixture.detectChanges();
    expect(titles()).toEqual(['old', 'new']);
    expect(all('.large')).toHaveLength(2);
  });

  it('writes the word of the chosen sort only, and names them all to the screen readers', () => {
    expect(all('.choice').map(choice => choice.textContent!.trim())).toEqual([expect.stringContaining('Severity'), 'schedule', 'category']);
    expect(all('mat-button-toggle button').map(button => button.getAttribute('aria-label'))).toEqual(['Sort by severity', 'Sort by oldest first', 'Sort by group']);
  });

  it('cuts the sound, or snoozes it, and says how to bring it back', () => {
    const keys = all<HTMLButtonElement>('.key');
    expect(labels()).toEqual(['Sound off', 'Snooze 5 min']);

    press(keys[1]);
    expect(alarmSound()).toBe('snooze');
    expect(labels()).toEqual(['Sound off', 'Resume 4:12']);

    press(keys[0]);
    expect(labels()).toEqual(['Sound on', 'Snooze 5 min']);

    // From Sound off, a Snooze brings the sound back by itself.
    expect(keys[1].disabled).toBe(false);
    press(keys[1]);
    expect(alarmSound()).toBe('snooze');

    press(keys[1]);
    expect(alarmSound()).toBe('on');
  });

  it('closes with its X', () => {
    press(all('.close')[0]);
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([
    [{}, ['No active alerts']],
    [{ disableNotifications: true }, ['No active emergencies', 'Notifications are turned off.']],
    [{ disableEmergencies: true }, ['No active notifications', 'Emergencies are turned off.']]
  ])('NT-5 with nothing to show, says so and what the settings turn off: %j', (settings, texts) => {
    shown.set([]);
    changeNotificationConfig(config, settings);
    fixture.detectChanges();
    expect(all('.empty span').map(({ textContent }) => textContent)).toEqual(texts);
    expect(labels()).toEqual(['Sound off', 'Snooze 5 min']);
  });

  it('NT-5 disables the sort while nothing shows, and keeps the choice', () => {
    const disabled = () => all<HTMLButtonElement>('mat-button-toggle button').map(button => button.disabled);
    press(all('mat-button-toggle button')[1]);
    shown.set([]);
    fixture.detectChanges();
    expect(disabled()).toEqual([true, true, true]);

    shown.set([fakeNotification({ path: 'notifications.new', value: { state: 'alarm', message: 'new' } })]);
    fixture.detectChanges();
    expect(disabled()).toEqual([false, false, false]);
    expect(all('.choice')[1].textContent).toContain('Oldest');
  });

  it('NT-5 disables the sort for the emergencies alone, with the notifications disabled', () => {
    changeNotificationConfig(config, { disableNotifications: true });
    fixture.detectChanges();
    expect(all<HTMLButtonElement>('mat-button-toggle button').map(button => button.disabled)).toEqual([true, true, true]);
  });

  it('NT-7 says why an emergency is silent when the settings mute it', () => {
    expect(all('.muted')).toEqual([]);
    emergencyMuted.set(true);
    fixture.detectChanges();
    expect(all('.muted')[0].textContent).toContain('Emergency sounds are muted in the options');
  });
});

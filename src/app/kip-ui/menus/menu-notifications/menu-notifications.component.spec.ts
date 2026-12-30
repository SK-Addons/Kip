import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../core/config/config.service';
import { AisProcessingService } from '../../../core/data/ais-processing.service';
import { NotificationsService, type INotification, type TAlarmSound } from '../../../core/notifications/notifications.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { changeNotificationConfig, fakeConfigService, type IFakeConfigService } from '../../../../test-helpers/config.test-helper';
import { fakeNotification } from '../../../../test-helpers/notification.test-helper';
import { MenuNotificationsComponent } from './menu-notifications.component';

describe('MenuNotificationsComponent', () => {
  let fixture: ComponentFixture<MenuNotificationsComponent>;
  let config: IFakeConfigService;
  const shown = signal<INotification[]>([]);
  const alarmSound = signal<TAlarmSound>('on');
  const emergencyMuted = signal(false);
  const notificationsDisabled = signal(false);
  const close = vi.fn();

  beforeEach(() => {
    config = fakeConfigService();
    alarmSound.set('on');
    emergencyMuted.set(false);
    notificationsDisabled.set(false);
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
      { provide: SidebarsService, useValue: { close, notificationsDisabled, phoneUpright: signal(false) } }
    ] });
    fixture = TestBed.createComponent(MenuNotificationsComponent);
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
    expect(keys[1].disabled).toBe(true);

    press(keys[0]);
    expect(alarmSound()).toBe('on');
  });

  it('closes with its X', () => {
    press(all('.close')[0]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('NT-5 with the notifications disabled, has no sort, and keeps the keys of the sound for the emergencies', () => {
    shown.set([]);
    changeNotificationConfig(config, { disableNotifications: true });
    fixture.detectChanges();
    expect(all('.empty').map(({ textContent }) => textContent)).toEqual(['Notifications disabled']);
    expect(all('.sort')).toEqual([]);
    expect(labels()).toEqual(['Sound off', 'Snooze 5 min']);
  });

  it('NT-5 with the emergencies disabled too, has nothing but that', () => {
    notificationsDisabled.set(true);
    changeNotificationConfig(config, { disableNotifications: true, disableEmergencies: true });
    fixture.detectChanges();
    expect(all('.off').map(({ textContent }) => textContent)).toEqual(['Notifications disabled']);
    expect(all('.key, .sort, notification-list')).toEqual([]);
  });

  it('NT-7 says why an emergency is silent when the settings mute it', () => {
    expect(all('.muted')).toEqual([]);
    emergencyMuted.set(true);
    fixture.detectChanges();
    expect(all('.muted')[0].textContent).toContain('Emergency sounds are muted in the options');
  });
});

import { formatDate } from '@angular/common';
import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuNotificationsComponent } from './menu-notifications.component';
import { INotification, NotificationsService, type TAlarmSound } from '../../../core/notifications/notifications.service';
import { NotificationsApiClientService } from '../../../core/notifications/notifications-api-client.service';
import { ToastService } from '../../../core/ui/toast.service';
import { ConfigService } from '../../../core/config/config.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import type { INotificationConfig } from '../../../core/interfaces/app-settings.interfaces';
import { fakeConfigService, type IFakeConfigService } from '../../../../test-helpers/config.test-helper';
import { ISignalKNotification, States } from '../../../core/interfaces/signalk-interfaces';

const ID = 'a987be59-d26f-46db-afeb-83987b837a8f';

describe('MenuNotificationsComponent', () => {
  let fixture: ComponentFixture<MenuNotificationsComponent>;
  let notifications: WritableSignal<INotification[]>;
  let config: IFakeConfigService;
  const canWrite = signal(true);
  const alarmSound = signal<TAlarmSound>('on');
  const setAlarmSound = vi.fn((sound: TAlarmSound) => alarmSound.set(sound));
  const api = {
    silence: vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: null })),
    acknowledge: vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: null })),
    clear: vi.fn(() => Promise.resolve({ ok: false as const, error: { reason: 'invalid' as const, statusCode: 400, message: 'Alarm cannot be cleared!' } }))
  };
  const toast = { show: vi.fn() };

  const alarm = (value: Partial<ISignalKNotification>): INotification => ({
    context: 'self',
    path: 'notifications.propulsion.port.temperature',
    since: '2026-01-01T00:00:00.000Z',
    fromZone: false,
    value: {
      state: States.Alarm, method: ['visual', 'sound'], message: 'Engine hot',
      ...value
    }
  });

  const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('.notif-key')) as HTMLButtonElement[];

  const change = (changes: Partial<INotificationConfig>): void => {
    config.setSettings({ notificationConfig: { ...config.settings.notificationConfig(), ...changes } });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    config = fakeConfigService();
    canWrite.set(true);
    alarmSound.set('on');
    notifications = signal<INotification[]>([]);
    Object.values(api).forEach(mock => mock.mockClear());
    toast.show.mockClear();
    await TestBed.configureTestingModule({
      imports: [MenuNotificationsComponent],
      providers: [
        { provide: ConfigService, useValue: config },
        { provide: AuthenticationService, useValue: { canWrite } },
        { provide: NotificationsService, useValue: {
          shown: notifications,
          alarmSound, snoozeLeft: signal(252), setAlarmSound
        } },
        { provide: NotificationsApiClientService, useValue: api },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(MenuNotificationsComponent);
  });

  it('enables Silence, Acknowledge and Clear from the status the server sends', () => {
    notifications.set([alarm({ id: ID, status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false } })]);
    fixture.detectChanges();

    expect(buttons().map(button => button.getAttribute('aria-label') + ':' + button.disabled))
      .toEqual(['Silence:false', 'Acknowledge:false', 'Clear:true']);
  });

  it('disables every action for a notification without id', () => {
    notifications.set([alarm({})]);
    fixture.detectChanges();

    expect(buttons().every(button => button.disabled)).toBe(true);
  });

  it('disables every action for a session that cannot write, not the mute', () => {
    canWrite.set(false);
    notifications.set([alarm({ id: ID, status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: true } })]);
    fixture.detectChanges();

    expect(buttons().every(button => button.disabled)).toBe(true);
    expect(fixture.nativeElement.querySelector('.action-button').disabled).toBe(false);
  });

  it('shows since when, with the date when it is not today', () => {
    const time = (): string => fixture.nativeElement.querySelector('.notif-time').textContent;
    const today = new Date();
    notifications.set([{ ...alarm({}), since: today.toISOString() }]);
    fixture.detectChanges();
    expect(time()).toBe(`Since ${formatDate(today, 'shortTime', 'en-US')}`);

    const before = new Date(2026, 0, 2, 13, 5);
    notifications.set([{ ...alarm({}), since: before.toISOString() }]);
    fixture.detectChanges();
    expect(time()).toBe(`Since ${formatDate(before, 'short', 'en-US')}`);
  });

  it('shows the location beside the message', () => {
    notifications.set([alarm({ id: ID, location: 'Engine Room' })]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.notif-text').textContent).toContain('Engine hot · Engine Room');
  });

  it('sends the action by id, and shows the server message when it is refused', async () => {
    notifications.set([alarm({ id: ID, status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: true } })]);
    fixture.detectChanges();

    buttons()[1].click();
    buttons()[2].click();
    await fixture.whenStable();

    expect(api.acknowledge).toHaveBeenCalledWith(ID);
    expect(api.clear).toHaveBeenCalledWith(ID);
    expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('Alarm cannot be cleared!'), 5000, true, 'problem');
  });

  it('cuts the sound, or snoozes it, and says how to bring it back', () => {
    const keys = () => Array.from(fixture.nativeElement.querySelectorAll('.action-button')) as HTMLButtonElement[];
    const label = (key: HTMLButtonElement): string => key.querySelector('.mdc-button__label')!.textContent!.trim();
    fixture.detectChanges();
    expect(keys().map(label)).toEqual(['Sound off', 'Snooze 5 min']);

    keys()[1].click();
    fixture.detectChanges();
    expect(alarmSound()).toBe('snooze');
    expect(keys().map(label)).toEqual(['Sound off', 'Resume 4:12']);

    keys()[0].click();
    fixture.detectChanges();
    expect(keys().map(label)).toEqual(['Sound on', 'Snooze 5 min']);
    expect(keys()[1].disabled).toBe(true);

    keys()[0].click();
    expect(alarmSound()).toBe('on');
  });

  it('says that notifications are disabled, without the button for their sound', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No notifications');
    expect(fixture.nativeElement.querySelector('.action-button')).not.toBeNull();

    change({ disableNotifications: true });
    expect(fixture.nativeElement.textContent).toContain('Notifications disabled');
    expect(fixture.nativeElement.querySelector('.action-button')).toBeNull();
  });
});

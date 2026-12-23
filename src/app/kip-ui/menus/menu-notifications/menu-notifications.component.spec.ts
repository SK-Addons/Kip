import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuNotificationsComponent } from './menu-notifications.component';
import { INotification, NotificationsService } from '../../../core/notifications/notifications.service';
import { NotificationsApiClientService } from '../../../core/notifications/notifications-api-client.service';
import { ToastService } from '../../../core/ui/toast.service';
import { DefaultNotificationConfig } from '../../../../default-config/config.blank.notification.const';
import { ISignalKNotification, States } from '../../../core/interfaces/signalk-interfaces';

const ID = 'a987be59-d26f-46db-afeb-83987b837a8f';

describe('MenuNotificationsComponent', () => {
  let fixture: ComponentFixture<MenuNotificationsComponent>;
  let notifications$: BehaviorSubject<INotification[]>;
  const api = {
    silence: vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: null })),
    acknowledge: vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: null })),
    clear: vi.fn(() => Promise.resolve({ ok: false as const, error: { reason: 'invalid' as const, statusCode: 400, message: 'Alarm cannot be cleared!' } }))
  };
  const toast = { show: vi.fn() };

  const alarm = (value: Partial<ISignalKNotification>): INotification => ({
    context: 'self',
    path: 'notifications.propulsion.port.temperature',
    value: {
      state: States.Alarm, method: ['visual', 'sound'], message: 'Engine hot', timestamp: '2026-12-20T10:00:00.000Z',
      ...value
    }
  });

  const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('.notif-key')) as HTMLButtonElement[];

  beforeEach(async () => {
    notifications$ = new BehaviorSubject<INotification[]>([]);
    Object.values(api).forEach(mock => mock.mockClear());
    toast.show.mockClear();
    await TestBed.configureTestingModule({
      imports: [MenuNotificationsComponent],
      providers: [
        { provide: NotificationsService, useValue: {
          observeNotifications: () => notifications$.asObservable(),
          observeNotificationConfiguration: () => new BehaviorSubject(DefaultNotificationConfig).asObservable(),
          mutePlayer: vi.fn()
        } },
        { provide: NotificationsApiClientService, useValue: api },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(MenuNotificationsComponent);
  });

  it('enables Silence, Acknowledge and Clear from the status the server sends', () => {
    notifications$.next([alarm({ id: ID, status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false } })]);
    fixture.detectChanges();

    expect(buttons().map(button => button.getAttribute('aria-label') + ':' + button.disabled))
      .toEqual(['Silence:false', 'Acknowledge:false', 'Clear:true']);
  });

  it('disables every action for a notification without id', () => {
    notifications$.next([alarm({})]);
    fixture.detectChanges();

    expect(buttons().every(button => button.disabled)).toBe(true);
  });

  it('shows the location beside the message', () => {
    notifications$.next([alarm({ id: ID, location: 'Engine Room' })]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.notif-text').textContent).toContain('Engine hot · Engine Room');
  });

  it('sends the action by id, and shows the server message when it is refused', async () => {
    notifications$.next([alarm({ id: ID, status: { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: true } })]);
    fixture.detectChanges();

    buttons()[1].click();
    buttons()[2].click();
    await fixture.whenStable();

    expect(api.acknowledge).toHaveBeenCalledWith(ID);
    expect(api.clear).toHaveBeenCalledWith(ID);
    expect(toast.show).toHaveBeenCalledWith(expect.stringContaining('Alarm cannot be cleared!'), 5000, true, 'problem');
  });
});

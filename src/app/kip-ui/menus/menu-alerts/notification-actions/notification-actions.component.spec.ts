import { BreakpointObserver, type BreakpointState } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { INotification } from '../../../../core/notifications/notifications.service';
import { NotificationsApiClientService } from '../../../../core/notifications/notifications-api-client.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { ToastService } from '../../../../core/ui/toast.service';
import { fakeNotification, NOTIFICATION_STATUS, type FakeNotification } from '../../../../../test-helpers/notification.test-helper';
import { NotificationActionsComponent } from './notification-actions.component';

describe('NotificationActionsComponent (NT-6)', () => {
  let fixture: ComponentFixture<NotificationActionsComponent>;
  const canWrite = signal(true);
  const phone = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
  const done = () => Promise.resolve({ ok: true as const, statusCode: 200, data: null });
  const api = { silence: vi.fn(done), acknowledge: vi.fn(done), clear: vi.fn(done) };
  const toast = { show: vi.fn() };
  const EMERGENCY: FakeNotification = { path: 'notifications.mob', value: { state: 'emergency', message: 'Person overboard', status: { ...NOTIFICATION_STATUS, canClear: true } } };

  beforeEach(() => {
    canWrite.set(true);
    phone.next({ matches: false, breakpoints: {} });
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [
      { provide: AuthenticationService, useValue: { canWrite } },
      { provide: BreakpointObserver, useValue: { observe: () => phone } },
      { provide: NotificationsApiClientService, useValue: api },
      { provide: ToastService, useValue: toast }
    ] });
    fixture = TestBed.createComponent(NotificationActionsComponent);
    fixture.componentRef.setInput('name', 'Engine hot');
  });

  const show = (change: FakeNotification = {}): INotification => {
    const item = fakeNotification(change);
    fixture.componentRef.setInput('item', item);
    fixture.detectChanges();
    return item;
  };
  const status = (change: Partial<typeof NOTIFICATION_STATUS>) => ({ ...NOTIFICATION_STATUS, ...change });
  const keys = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
  const text = (key: HTMLButtonElement) => key.querySelector('.mdc-button__label')!.textContent!.trim();
  /** The words of the buttons, those that cannot be pressed in brackets. */
  const words = () => keys().map(key => key.disabled || key.getAttribute('aria-disabled') === 'true' ? `[${text(key)}]` : text(key));
  const press = (word: string) => {
    keys().find(key => text(key) === word)!.click();
    fixture.detectChanges();
  };

  it('has a button only when its condition is met', () => {
    show();
    expect(words()).toEqual(['Silence', 'Acknowledge']);
    show({ value: { method: ['visual'] } });
    expect(words()).toEqual(['Acknowledge']);
    show({ value: { status: status({ canClear: true }) } });
    expect(words()).toEqual(['Clear', 'Silence', 'Ack']);
    show({ value: { status: status({ canAcknowledge: false, canSilence: false }) } });
    expect(words()).toEqual(['[Silence]']);
    show({ value: { id: undefined } });
    expect(words()).toEqual([]);
  });

  it('has no Silence for another vessel, nor for a level that is no alert', () => {
    show({ context: 'vessels.urn:mrn:imo:mmsi:123456789' });
    expect(words()).toEqual(['Acknowledge']);
    show({ value: { state: 'normal' } });
    expect(words()).toEqual(['Acknowledge']);
  });

  it('says what is done already, in the same place', () => {
    show({ value: { method: ['visual'], status: status({ silenced: true }) } });
    expect(words()).toEqual(['[Silenced]', 'Acknowledge']);
    show({ value: { method: [], status: status({ silenced: true, acknowledged: true }) } });
    expect(words()).toEqual(['[Acknowledged]']);
    show({ ...EMERGENCY, value: { ...EMERGENCY.value, status: status({ acknowledged: true }) } });
    expect(words()).toEqual(['[Alarm stopped]']);
  });

  it('shortens Acknowledge on a phone, not for the screen readers', () => {
    phone.next({ matches: true, breakpoints: {} });
    show();
    expect(words()).toEqual(['Silence', 'Ack']);
    expect(keys()[1].getAttribute('aria-label')).toBe('Acknowledge: Engine hot');
  });

  it('disables the buttons of a session that cannot write', () => {
    canWrite.set(false);
    show();
    expect(words()).toEqual(['[Silence]', '[Acknowledge]']);
  });

  it('sends the action by id, and says why it is refused', async () => {
    api.acknowledge.mockResolvedValueOnce({ ok: false, error: { reason: 'invalid', statusCode: 400, message: 'Alarm already acknowledged!' } } as never);
    const { value: { id } } = show();
    press('Silence');
    expect(api.silence).toHaveBeenCalledWith(id);
    expect(toast.show).not.toHaveBeenCalled();

    press('Acknowledge');
    await vi.waitFor(() => expect(toast.show).toHaveBeenCalledWith('Acknowledge failed: Alarm already acknowledged!', 5000, true, 'problem'));
  });

  it('clears a notification at once, and an emergency after a confirmation', () => {
    show({ value: { status: status({ canClear: true }) } });
    press('Clear');
    expect(api.clear).toHaveBeenCalledOnce();

    show(EMERGENCY);
    expect(words()).toEqual(['Clear', 'Stop alarm']);
    press('Clear');
    expect(words()).toEqual(['Cancel', 'Confirm']);
    press('Cancel');
    expect(words()).toEqual(['Clear', 'Stop alarm']);
    expect(api.clear).toHaveBeenCalledOnce();

    press('Clear');
    press('Confirm');
    expect(api.clear).toHaveBeenCalledTimes(2);
    expect(words()).toEqual(['Clear', 'Stop alarm']);
  });

  it('keeps the keyboard focus on a button when others take its place', () => {
    document.body.appendChild(fixture.nativeElement);
    show(EMERGENCY);
    const focused = () => document.activeElement?.getAttribute('data-action');
    press('Clear');
    TestBed.tick();
    expect(focused()).toBe('cancel');
    press('Cancel');
    TestBed.tick();
    expect(focused()).toBe('clear');

    press('Clear');
    press('Confirm');
    TestBed.tick();
    expect(focused()).toBe('clear');

    const stop = keys().at(-1)!;
    stop.focus();
    show({ ...EMERGENCY, value: { ...EMERGENCY.value, status: status({ acknowledged: true }) } });
    expect(document.activeElement).toBe(stop);
    stop.click();
    expect(api.acknowledge).not.toHaveBeenCalled();
  });

  it('keeps asking when the emergency is updated, not once another one takes its place', () => {
    show(EMERGENCY);
    press('Clear');
    show({ ...EMERGENCY, value: { ...EMERGENCY.value, message: 'Man overboard' } });
    expect(words()).toEqual(['Cancel', 'Confirm']);
    show({ ...EMERGENCY, value: { ...EMERGENCY.value, id: 'another' } });
    expect(words()).toEqual(['Clear', 'Stop alarm']);
  });
});

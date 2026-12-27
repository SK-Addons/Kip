import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { signal } from '@angular/core';
import { AuthenticationService } from '../../../../../core/session/authentication.service';
import { DeviceAccessService } from '../../../../../core/session/device-access.service';
import { LocalConfigService } from '../../../../../core/config/local-config.service';
import { ToastService } from '../../../../../core/ui/toast.service';
import { DialogService } from '../../../../../core/ui/dialog.service';
import { SsoSignInService } from '../../../../../core/session/sso-sign-in.service';
import { SettingsSessionComponent, sessionView } from './session.component';
import type { ISession, TSessionKind, TSkUserLevel } from '../../../../../core/interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../../../../test-helpers/session.test-helper';
import { ConnectionStateMachine } from '../../../../../core/signalk/connection-state-machine.service';
import { SignalKConnectionService } from '../../../../../core/signalk/signalk-connection.service';

const session = (kind: TSessionKind, level: TSkUserLevel | null = null, extra: Partial<ISession> = {}): ISession =>
  sessionOf(kind, { name: kind === 'user' ? 'captain' : kind === 'device' ? 'helm-display' : null, level, deviceAccessRequestsAllowed: true, ...extra });
const actions = (kind: TSessionKind, level: TSkUserLevel | null = null, requested: string | null = null): string[] =>
  sessionView(session(kind, level), requested).buttons.map(button => button.action);

describe('sessionView', () => {
  it('shows a signed-in user with its level and the sign-out actions', () => {
    const view = sessionView(session('user', 'admin'), null);
    expect(view.title).toBe('Signed in as: captain');
    expect(view.chip).toEqual({ label: 'Admin', tone: 'elevated' });
    expect(actions('user', 'admin')).toEqual(['sign-out', 'switch-user']);
  });

  it('marks Read/Write and Read only access apart from Admin', () => {
    expect(sessionView(session('user', 'readwrite'), null).chip?.tone).toBe('primary');
    expect(sessionView(session('user', 'readonly'), null).chip).toEqual({ label: 'Read only', tone: 'neutral' });
  });

  it('says under Sign out and Switch user that they also apply to the Admin UI of this browser', () => {
    expect(sessionView(session('user', 'admin'), null).hint).toContain('also apply to the Signal K Admin UI open in this browser');
    expect(sessionView(session('device', 'readwrite'), null).hint).toBeNull();
  });

  it('C3 says a read-only user cannot change the boat data', () => {
    expect(sessionView(session('user', 'readonly'), null).text).toBe('You can view the boat data but not change it.');
    expect(sessionView(session('user', 'readwrite'), null).text).toBeNull();
  });

  it('C6/C7 shows a device session with the approved level in one sentence, and says when it cannot change the boat data', () => {
    const view = sessionView(session('device', 'readonly'), null);
    expect(view.title).toBe('Device access: helm-display');
    expect(view.id).toBe('helm-display');
    expect(view.text).toBe('This device connects on its own: nobody needs to sign in. It can view the boat data but not change it.');
    expect(view.chip).toEqual({ label: 'Read only', tone: 'neutral' });
    expect(sessionView(session('device', 'readwrite'), null).text).toBe('This device connects on its own: nobody needs to sign in.');
  });

  it('C6/C7 D20 shows a device by its name, with its id under it to find it in the Admin UI', () => {
    const view = sessionView(session('device', 'readwrite'), null, ' Mast ');
    expect(view.title).toBe('Device access: Mast');
    expect(view.id).toBe('helm-display');
    expect(sessionView(session('user', 'admin'), null, 'Mast').id).toBeUndefined();
  });

  it('offers sign-in and device access when nobody is signed in', () => {
    expect(sessionView(session('anonymous'), null).title).toBe('Connected without signing in');
    expect(actions('anonymous')).toEqual(['request-device-access', 'sign-in']);
  });

  it('offers no action when the server security is off', () => {
    const view = sessionView(session('open'), null);
    expect(view.chip).toEqual({ label: 'Full access', tone: 'elevated' });
    expect(view.buttons).toEqual([]);
  });

  it('shows a device token session and a pending request', () => {
    expect(actions('device', 'readwrite')).toEqual(['remove-device-access']);
    const pending = sessionView(session('anonymous'), 'Mast');
    expect(pending.chip).toEqual({ label: 'Waiting for approval', tone: 'tertiary' });
    expect(pending.buttons.map(button => button.action)).toEqual(['open-access-requests', 'cancel-request']);
    expect(pending.buttons[0].adminPath).toBe('security/access/requests');
  });

  it('U-A6 shows a new name waiting for approval under the device\'s name, with no Cancel request but Remove device access', () => {
    const view = sessionView(session('device', 'readwrite'), 'Helm', 'Mast');
    expect(view.title).toBe('Device access: Mast');
    expect(view.id).toBe('helm-display');
    expect(view.chip).toEqual({ label: 'Read/Write', tone: 'primary' });
    expect(view.text).toBe('The new name "Helm" waits for approval in the Signal K Admin UI, under Security › Access Requests. This device keeps its access meanwhile.');
    expect(view.buttons.map(button => button.action)).toEqual(['open-access-requests', 'remove-device-access']);
  });

  it('does not offer device access when the server refuses access requests', () => {
    expect(sessionView(session('anonymous', null, { deviceAccessRequestsAllowed: false }), null).buttons.map(b => b.action))
      .toEqual(['sign-in']);
  });
});

describe('SettingsSessionComponent', () => {
  const requestDeviceAccess = vi.fn().mockResolvedValue('cancelled');
  const show = vi.fn();
  const removeDeviceAccessToken = vi.fn();
  const setSignInExpected = vi.fn();
  const openSignInDialog = vi.fn().mockReturnValue(of(undefined));
  const openDeviceAccessDialog = vi.fn();
  const logout = vi.fn().mockResolvedValue(undefined);
  const cancelDeviceAccessRequest = vi.fn();
  const ssoSignIn = vi.fn();
  const dataStreamLost = signal({ lost: false, since: null as Date | null });

  const create = (session: ISession, requested: string | null = null) => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [SettingsSessionComponent],
      providers: [
        { provide: AuthenticationService, useValue: { session: signal(session), removeDeviceAccessToken, logout, cancelDeviceAccessRequest, requestedDeviceName: signal(requested) } },
        { provide: DeviceAccessService, useValue: { request: requestDeviceAccess } },
        { provide: LocalConfigService, useValue: { setSignInExpected, kipUUID: () => 'kip-1', deviceName: signal('Mast') } },
        { provide: ToastService, useValue: { show } },
        { provide: DialogService, useValue: { openSignInDialog, openDeviceAccessDialog } },
        { provide: SsoSignInService, useValue: { signIn: ssoSignIn } },
        { provide: ConnectionStateMachine, useValue: { dataStreamLost } },
        { provide: SignalKConnectionService, useValue: { serverUrl: 'http://boat.local:3000' } }
      ]
    });
    const fixture = TestBed.createComponent(SettingsSessionComponent);
    fixture.detectChanges();
    return fixture;
  };
  /** Clicks a button by what it does (`data-action`), not by its label. */
  const click = async (fixture: ReturnType<typeof create>, action: string): Promise<void> => {
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`button[data-action="${action}"]`);
    if (!button) throw new Error(`no ${action} button`);
    button.click();
    await fixture.whenStable();
  };

  it('C6 D20 names the device in its title, and gives its id on a line under it', () => {
    const element = create(sessionOf('device', { name: 'kip-1', level: 'readwrite' })).nativeElement as HTMLElement;

    expect(element.querySelector('h3')?.textContent).toBe('Device access: Mast');
    expect(element.querySelector('.session-id')?.textContent?.trim()).toBe('ID kip-1');
  });

  it('links a waiting request to the Access Requests of the server\'s Admin UI, in a new tab', () => {
    const link = (create(sessionOf('anonymous', { deviceAccessRequestsAllowed: true }), 'Mast').nativeElement as HTMLElement)
      .querySelector<HTMLAnchorElement>('a[data-action="open-access-requests"]');

    expect(link?.href).toBe('http://boat.local:3000/admin/#/security/access/requests');
    expect(link?.target).toBe('_blank');
  });

  it('greys the session actions while KIP has lost the server, and gives them back when it returns', () => {
    const fixture = create(sessionOf('user', { level: 'admin' }));
    const buttons = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button[data-action]')];

    dataStreamLost.set({ lost: true, since: new Date() });
    fixture.detectChanges();
    expect(buttons().length).toBeGreaterThan(0);
    expect(buttons().every(button => button.disabled)).toBe(true);

    dataStreamLost.set({ lost: false, since: null });
    fixture.detectChanges();
    expect(buttons().some(button => button.disabled)).toBe(false);
  });

  it.each([[true, 1], [false, 0]] as const)('U-A4 explains device access before requesting it (sent: %s)', async (confirmed, requests) => {
    const fixture = create(sessionOf('anonymous', { deviceAccessRequestsAllowed: true }));
    openDeviceAccessDialog.mockReturnValue(of(confirmed ? 'Mast' : null));

    await click(fixture, 'request-device-access');

    expect(openDeviceAccessDialog).toHaveBeenCalled();
    expect(requestDeviceAccess).toHaveBeenCalledTimes(requests);
    if (requests) expect(requestDeviceAccess).toHaveBeenCalledWith('Mast');
  });

  it.each(['denied', 'failed'] as const)('E7 E8 tells the user about a %s device access request', async outcome => {
    const fixture = create(sessionOf('anonymous', { deviceAccessRequestsAllowed: true }));
    openDeviceAccessDialog.mockReturnValue(of('Mast'));
    requestDeviceAccess.mockResolvedValueOnce(outcome);

    await click(fixture, 'request-device-access');

    expect(show).toHaveBeenCalledTimes(1);
  });

  it.each([['sign-in', 'anonymous'], ['switch-user', 'user']] as const)('%s opens the sign-in dialog over KIP', async (action, kind) => {
    const fixture = create(sessionOf(kind, { level: kind === 'user' ? 'admin' : null }));

    await click(fixture, action);

    expect(openSignInDialog).toHaveBeenCalledWith(false);
    expect(ssoSignIn).not.toHaveBeenCalled();
  });

  it.each([['sign-in', 'anonymous'], ['switch-user', 'user']] as const)('D13 %s with SSO sends the page to the provider and remembers signing in', async (action, kind) => {
    const sso = { enabled: true, autoLogin: false, loginUrl: '/signalk/v1/auth/oidc/login', providerName: 'SSO' };
    const fixture = create(sessionOf(kind, { level: kind === 'user' ? 'admin' : null, sso }));
    openSignInDialog.mockReturnValueOnce(of('sso'));

    await click(fixture, action);

    expect(setSignInExpected).toHaveBeenCalledWith(true);
    expect(ssoSignIn).toHaveBeenCalledWith(sso);
  });

  it('D15 Sign out signs out of Signal K and remembers not to ask at the next start', async () => {
    const fixture = create(sessionOf('user', { name: 'captain', level: 'admin' }));

    await click(fixture, 'sign-out');

    expect(setSignInExpected).toHaveBeenCalledWith(false);
    expect(logout).toHaveBeenCalled();
    expect(setSignInExpected.mock.invocationCallOrder[0]).toBeLessThan(logout.mock.invocationCallOrder[0]);
  });

  it('U-A4 cancels a device access request that waits for approval', async () => {
    const fixture = create(sessionOf('anonymous', { deviceAccessRequestsAllowed: true }), 'Mast');

    await click(fixture, 'cancel-request');

    expect(cancelDeviceAccessRequest).toHaveBeenCalled();
  });

  it('U-A5 removing device access starts over on the sign-in dialog', async () => {
    const fixture = create(sessionOf('device', { name: 'kip-1', level: 'readwrite' }));

    await click(fixture, 'remove-device-access');

    expect(setSignInExpected).toHaveBeenCalledWith(true);
    expect(removeDeviceAccessToken).toHaveBeenCalled();
  });
});

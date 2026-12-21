import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { signal } from '@angular/core';
import { AuthenticationService } from '../../../../../core/services/authentication.service';
import { SettingsService } from '../../../../../core/services/settings.service';
import { SignalkRequestsService } from '../../../../../core/services/signalk-requests.service';
import { DialogService } from '../../../../../core/services/dialog.service';
import { SettingsSessionComponent, sessionView } from './session.component';
import type { ISession, TSessionKind, TSkUserLevel } from '../../../../../core/interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../../../../test-helpers/session.test-helper';

const session = (kind: TSessionKind, level: TSkUserLevel | null = null, extra: Partial<ISession> = {}): ISession =>
  sessionOf(kind, { name: kind === 'user' ? 'captain' : kind === 'device' ? 'helm-display' : null, level, deviceAccessRequestsAllowed: true, ...extra });
const actions = (kind: TSessionKind, level: TSkUserLevel | null = null, pending = false): string[] =>
  sessionView(session(kind, level), pending).buttons.map(button => button.action);

describe('sessionView', () => {
  it('shows a signed-in user with its level and the sign-out actions', () => {
    const view = sessionView(session('user', 'admin'), false);
    expect(view.title).toBe('Signed in as: captain');
    expect(view.chip).toEqual({ label: 'Admin', tone: 'elevated' });
    expect(actions('user', 'admin')).toEqual(['sign-out', 'switch-user']);
  });

  it('marks Read/Write and Read only access apart from Admin', () => {
    expect(sessionView(session('user', 'readwrite'), false).chip?.tone).toBe('primary');
    expect(sessionView(session('user', 'readonly'), false).chip).toEqual({ label: 'Read only', tone: 'neutral' });
  });

  it('explains Sign out and Switch user to a signed-in user', () => {
    expect(sessionView(session('user', 'admin'), false).notes.map(note => note.action)).toEqual(['Sign out', 'Switch user']);
  });

  it('C3 says a read-only user cannot change the boat data', () => {
    expect(sessionView(session('user', 'readonly'), false).text[0]).toBe('Read only: you can view the boat data but not change it.');
    expect(sessionView(session('user', 'readwrite'), false).text.join(' ')).not.toContain('Read only');
  });

  it('C6/C7 shows a device session with the approved level, without explaining tokens', () => {
    const view = sessionView(session('device', 'readonly'), false);
    expect(view.text[0]).toMatch(/^This device connects to Signal K on its own/);
    expect(view.notes.map(note => note.action)).toEqual(['Remove device access', 'Change the access level']);
    expect(view.chip).toEqual({ label: 'Read only', tone: 'neutral' });
  });

  it('offers sign-in and device access when nobody is signed in', () => {
    expect(sessionView(session('anonymous'), false).title).toBe('Connected without signing in');
    expect(actions('anonymous')).toEqual(['request-device-access', 'sign-in']);
  });

  it('offers no action when the server security is off', () => {
    const view = sessionView(session('open'), false);
    expect(view.chip).toEqual({ label: 'Full access', tone: 'elevated' });
    expect(view.buttons).toEqual([]);
  });

  it('shows a device token session and a pending request', () => {
    expect(actions('device', 'readwrite')).toEqual(['remove-device-access']);
    const pending = sessionView(session('anonymous'), true);
    expect(pending.chip).toEqual({ label: 'Waiting for approval', tone: 'tertiary' });
    expect(pending.buttons.map(button => button.action)).toEqual(['cancel-request']);
  });

  it('does not offer device access when the server refuses access requests', () => {
    expect(sessionView(session('anonymous', null, { deviceAccessRequestsAllowed: false }), false).buttons.map(b => b.action))
      .toEqual(['sign-in']);
  });
});

describe('SettingsSessionComponent', () => {
  const requestDeviceAccessToken = vi.fn();
  const removeDeviceAccessToken = vi.fn();
  const setSignInExpected = vi.fn();
  const openSignInDialog = vi.fn().mockReturnValue(of(undefined));
  const openDeviceAccessDialog = vi.fn();

  const create = (session: ISession) => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [SettingsSessionComponent],
      providers: [
        { provide: AuthenticationService, useValue: { session: signal(session), removeDeviceAccessToken } },
        { provide: SettingsService, useValue: { setSignInExpected } },
        { provide: SignalkRequestsService, useValue: { requestDeviceAccessToken, deviceAccessPending: signal(false) } },
        { provide: DialogService, useValue: { openSignInDialog, openDeviceAccessDialog } }
      ]
    });
    const fixture = TestBed.createComponent(SettingsSessionComponent);
    fixture.detectChanges();
    return fixture;
  };
  const click = async (fixture: ReturnType<typeof create>, label: string): Promise<void> => {
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(b => b.textContent?.includes(label))?.click();
    await fixture.whenStable();
  };

  it.each([[true, 1], [false, 0]] as const)('U-A4 explains device access before requesting it (sent: %s)', async (confirmed, requests) => {
    const fixture = create(sessionOf('anonymous', { deviceAccessRequestsAllowed: true }));
    openDeviceAccessDialog.mockReturnValue(of(confirmed));

    await click(fixture, 'Request device access');

    expect(openDeviceAccessDialog).toHaveBeenCalled();
    expect(requestDeviceAccessToken).toHaveBeenCalledTimes(requests);
  });

  it.each([['Sign in', 'anonymous'], ['Switch user', 'user']] as const)('%s opens the sign-in dialog over KIP', async (label, kind) => {
    const fixture = create(sessionOf(kind, { level: kind === 'user' ? 'admin' : null }));

    await click(fixture, label);

    expect(openSignInDialog).toHaveBeenCalledWith(false);
  });

  it('U-A5 removing device access starts over on the sign-in dialog', async () => {
    const fixture = create(sessionOf('device', { name: 'kip-1', level: 'readwrite' }));

    await click(fixture, 'Remove device access');

    expect(setSignInExpected).toHaveBeenCalledWith(true);
    expect(removeDeviceAccessToken).toHaveBeenCalled();
  });
});

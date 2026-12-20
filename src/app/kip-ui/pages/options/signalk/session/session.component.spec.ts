import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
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
    expect(view.title).toBe('Signed in as captain');
    expect(view.chip).toEqual({ label: 'Admin', tone: 'elevated' });
    expect(actions('user', 'admin')).toEqual(['sign-out', 'switch-user']);
  });

  it('marks Read/Write and Read only access apart from Admin', () => {
    expect(sessionView(session('user', 'readwrite'), false).chip?.tone).toBe('primary');
    expect(sessionView(session('user', 'readonly'), false).chip).toEqual({ label: 'Read only', tone: 'neutral' });
  });

  it.each([['C3', 'user'], ['C7', 'device']] as const)('%s says a read-only %s cannot change the boat data', (_id, kind) => {
    expect(sessionView(session(kind, 'readonly'), false).text).toContain('Read only: you can view the boat data but not change it.');
    expect(sessionView(session(kind, 'readwrite'), false).text).not.toContain('Read only');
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
  it.each([[true, 1], [false, 0]] as const)('U-A4 explains the access levels before requesting device access (confirmed: %s)', async (confirmed, requests) => {
    const requestDeviceAccessToken = vi.fn();
    const openConfirmationDialog = vi.fn().mockReturnValue(of(confirmed));
    TestBed.configureTestingModule({
      imports: [SettingsSessionComponent],
      providers: [
        { provide: AuthenticationService, useValue: { session: signal(sessionOf('anonymous', { deviceAccessRequestsAllowed: true })) } },
        { provide: SettingsService, useValue: {} },
        { provide: SignalkRequestsService, useValue: { requestDeviceAccessToken, deviceAccessPending: signal(false) } },
        { provide: DialogService, useValue: { openConfirmationDialog } },
        { provide: Router, useValue: { navigate: vi.fn() } }
      ]
    });
    const fixture = TestBed.createComponent(SettingsSessionComponent);
    fixture.detectChanges();
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(b => b.textContent?.includes('Request device access'));

    button?.click();
    await fixture.whenStable();

    expect(openConfirmationDialog).toHaveBeenCalledWith(expect.objectContaining({ confirmBtnText: 'Send request' }));
    expect(requestDeviceAccessToken).toHaveBeenCalledTimes(requests);
  });
});

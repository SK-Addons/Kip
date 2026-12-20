import { describe, expect, it } from 'vitest';
import { sessionView } from './session.component';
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
    expect(actions('device', 'readwrite')).toEqual(['remove-device-access', 'sign-in']);
    const pending = sessionView(session('anonymous'), true);
    expect(pending.chip).toEqual({ label: 'Waiting for approval', tone: 'tertiary' });
    expect(pending.buttons.map(button => button.action)).toEqual(['cancel-request']);
  });

  it('does not offer device access when the server refuses access requests', () => {
    expect(sessionView(session('anonymous', null, { deviceAccessRequestsAllowed: false }), false).buttons.map(b => b.action))
      .toEqual(['sign-in']);
  });
});

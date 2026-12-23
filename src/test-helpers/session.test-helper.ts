import { computed, type Signal } from '@angular/core';
import type { ISession, TSessionKind } from '../app/core/interfaces/signalk-auth.interfaces';
import { identityOf } from '../app/core/session/authentication.service';

/**
 * A session for tests: no user name or level, anonymous read allowed only for `anonymous`, no SSO.
 *
 * @param kind The session kind.
 * @param overrides Fields to set.
 * @returns The session.
 * @example sessionOf('user', { name: 'captain', level: 'admin' })
 */
export function sessionOf(kind: TSessionKind, overrides: Partial<ISession> = {}): ISession {
  return {
    kind,
    name: null,
    level: null,
    anonymousReadAllowed: kind === 'anonymous',
    deviceAccessRequestsAllowed: false,
    sso: { enabled: false, autoLogin: false, loginUrl: null, providerName: null },
    ...overrides
  };
}

/**
 * What `AuthenticationService` derives from its session, computed the same way, for a fake of it.
 *
 * @param session The session, which the test sets.
 * @returns The session and the signals that follow it.
 * @example const auth = { ...fakeAuthSignals(session), login: vi.fn() };
 */
export function fakeAuthSignals(session: Signal<ISession>) {
  const isUserSession = computed(() => session().kind === 'user');
  const isDeviceSession = computed(() => session().kind === 'device');
  return {
    session,
    isUserSession,
    isDeviceSession,
    isSignedIn: computed(() => isUserSession() || isDeviceSession()),
    identity: computed(() => identityOf(session()))
  };
}

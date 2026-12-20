import type { ISession, TSessionKind } from '../app/core/interfaces/signalk-auth.interfaces';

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

import type { ISession, TSkUserLevel } from '../interfaces/signalk-auth.interfaces';

/**
 * Where the configuration is read and saved for a session (`session-scenarios.md`, section 3):
 * - `server`: read and saved in the user's or device's folder on the server;
 * - `server-read-only`: read from the server, changes kept in memory until KIP reloads;
 * - `browser`: read and saved in this browser.
 */
export type TConfigStorage = 'server' | 'server-read-only' | 'browser';

/**
 * Where the configuration lives for a session. A signed-in user or device keeps it on the server; only
 * Read/Write and Admin may save there. Anyone else, or a server with security off, uses the browser.
 *
 * @param session The current session.
 * @returns The storage for that session.
 * @example configStorageFor(auth.session()) // 'server-read-only' for a read-only account
 */
export function configStorageFor(session: ISession): TConfigStorage {
  if (session.kind !== 'user' && session.kind !== 'device') return 'browser';
  return levelCanWrite(session.level) ? 'server' : 'server-read-only';
}

/**
 * Whether a Signal K access level may change data and save: Read/Write and Admin.
 *
 * @param level The user's or device's level.
 * @returns True for `readwrite` and `admin`.
 * @example levelCanWrite(session.level)
 */
export function levelCanWrite(level: TSkUserLevel | null): boolean {
  return level === 'admin' || level === 'readwrite';
}

/**
 * Whether KIP opens the sign-in page at startup: nobody is signed in and the server requires it, or the
 * server allows anonymous read but a user signs in on this device.
 *
 * @param session The session found at startup.
 * @param signInExpected A user signs in on this device (`connectionConfig.signInExpected`).
 * @returns True to open the sign-in page.
 * @example needsSignInPage(auth.session(), config.signInExpected)
 */
export function needsSignInPage(session: ISession, signInExpected: boolean): boolean {
  return session.kind === 'signed-out' || (session.kind === 'anonymous' && signInExpected);
}

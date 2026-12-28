import type { ISession } from '../interfaces/signalk-auth.interfaces';
import { levelCanWrite } from '../session/authentication.service';

/**
 * Where the configuration is read and saved (`session-scenarios.md`, section 3):
 * - `server`: read and saved in the user's or device's folder on the server;
 * - `server-read-only`: read from the server, changes kept in memory until KIP reloads;
 * - `browser`: read and saved in this browser.
 */
export type TConfigStorage = 'server' | 'server-read-only' | 'browser';

/** What a session may do with the configuration. */
export interface IConfigAccess {
  storage: TConfigStorage;
  /** Changes are saved, on the server or in this browser. */
  canSave: boolean;
  /** Whole profiles may be made, replaced or opened: the Configurations tab, Start fresh, the first-start answers. */
  canReplace: boolean;
  /** Configurations in the Global scope may be written, such as the default configuration template. */
  canWriteGlobal: boolean;
}

/** What read-only access allows: changes last until KIP reloads. */
export const READ_ONLY_ACCESS: IConfigAccess = { storage: 'server-read-only', canSave: false, canReplace: false, canWriteGlobal: false };

/**
 * What a session may do with the configuration. A signed-in user or device keeps it on the server; only
 * Read/Write and Admin may save there, and only Admin may write Global. Anyone else, or a server with
 * security off, uses the browser (applicationData is off when security is).
 *
 * @param session The current session.
 * @returns Its access.
 * @example configAccessFor(auth.session()).storage // 'server-read-only' for a read-only account
 */
export function configAccessFor(session: ISession): IConfigAccess {
  if (session.kind !== 'user' && session.kind !== 'device') {
    return { storage: 'browser', canSave: true, canReplace: true, canWriteGlobal: false };
  }
  if (!levelCanWrite(session.level)) return READ_ONLY_ACCESS;
  return { storage: 'server', canSave: true, canReplace: true, canWriteGlobal: session.level === 'admin' };
}

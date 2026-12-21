/**
 * Signal K server authentication types. `@signalk/server-api` has no type for these responses.
 */

/** A Signal K permission level (`skPrincipal.permissions`): of a user, or of a device access token. */
export type TSkUserLevel = 'admin' | 'readwrite' | 'readonly';

/**
 * Answer of `GET /skServer/loginStatus`. The server owns its shape: every field is optional and read
 * defensively.
 */
export interface ISkLoginStatus {
  /** `'loggedIn'` when the request carried a valid session cookie or token. */
  status?: string;
  /** False only when the server's security is switched off. */
  authenticationRequired?: boolean;
  /** The server's `allow_readonly`: a request without credentials may read. */
  readOnlyAccess?: boolean;
  /** Permission of the signed-in principal. */
  userLevel?: string;
  /** User name, or the client id of a device access token. */
  username?: string;
  allowDeviceAccessRequests?: boolean;
  oidcEnabled?: boolean;
  oidcAutoLogin?: boolean;
  oidcLoginUrl?: string;
  oidcProviderName?: string;
}

/**
 * What the current session is:
 * - `unknown`: not checked yet;
 * - `user`: a signed-in user (session cookie);
 * - `device`: a device access token, no user;
 * - `anonymous`: no credentials, on a server that lets anyone read;
 * - `signed-out`: no credentials, on a server that requires them;
 * - `open`: the server's security is off: no sign-in, anyone can read and write.
 */
export type TSessionKind = 'unknown' | 'user' | 'device' | 'anonymous' | 'signed-out' | 'open';

/** SSO (OpenID Connect) as the server offers it. */
export interface ISsoInfo {
  enabled: boolean;
  autoLogin: boolean;
  loginUrl: string | null;
  providerName: string | null;
}

/** The session state KIP derives from `loginStatus`. */
export interface ISession {
  kind: TSessionKind;
  /** User name, or the device client id. */
  name: string | null;
  level: TSkUserLevel | null;
  /** The server lets a visitor read without signing in. */
  anonymousReadAllowed: boolean;
  deviceAccessRequestsAllowed: boolean;
  sso: ISsoInfo;
}

/** A device access token kept in the browser. */
export interface IDeviceAccessToken {
  token: string;
  /** Expiry in seconds since 1970, or null when it never expires. */
  expiry: number | null;
  /** Client id the token was issued to (`device` in its payload). */
  deviceId: string | null;
}

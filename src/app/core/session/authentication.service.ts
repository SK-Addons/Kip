import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject, lastValueFrom, timeout } from 'rxjs';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { skHttpRequest } from '../signalk/signalk-http-request.util';
import type { ISkHttpError } from '../interfaces/signalk-http.interfaces';
import type {
  IDeviceAccessToken, ISession, ISkLoginStatus, TSessionKind, TSkUserLevel
} from '../interfaces/signalk-auth.interfaces';

const DEVICE_TOKEN_KEY = 'authorization_token';
/** localStorage: the address of this display's device access request while it waits, to wait on it again. */
const PENDING_ACCESS_REQUEST_KEY = 'kipDeviceAccessRequest';
/** sessionStorage flag: device access ended, to tell the user at the sign-in, or at the next start. */
const DEVICE_ACCESS_ENDED_KEY = 'kipDeviceAccessEnded';
export const LOGIN_STATUS_PATH = '/skServer/loginStatus';
export const LOGIN_PATH = '/signalk/v1/auth/login';
const LOGOUT_PATH = '/signalk/v1/auth/logout';
const ACCESS_REQUEST_PATH = '/signalk/v1/access/requests';
/** How often KIP asks whether a device access request was answered. */
const ACCESS_REQUEST_POLL_MS = 2000;
/** How long KIP waits to learn whether an earlier request still waits: a hung server must not block the dialog. */
const PENDING_CHECK_TIMEOUT_MS = 5000;
/** How a device access request names this device in the Admin UI (D20): the admin tells the devices apart by it. */
const accessDescription = (deviceName: string): string => `KIP Device - ${deviceName}`;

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
 * @param signInExpected A user signs in on this device (`LocalConfigService.signInExpected`).
 * @returns True to open the sign-in page.
 * @example needsSignInPage(auth.session(), localConfig.signInExpected())
 */
export function needsSignInPage(session: ISession, signInExpected: boolean): boolean {
  return session.kind === 'signed-out' || (session.kind === 'anonymous' && signInExpected);
}

/** A device access request waiting for the administrator, the device id and the name it was sent under. */
interface IPendingRequest {
  href: string;
  clientId: string;
  deviceName?: string;
}

/**
 * The request this device sent under `clientId` and kept in this browser; null when there is none, or when it was
 * sent under another id. A plain address, as earlier KIP versions kept it, counts for any id, with no name.
 */
function readPendingRequest(clientId: string): IPendingRequest | null {
  const stored = localStorage.getItem(PENDING_ACCESS_REQUEST_KEY);
  if (!stored) return null;
  let pending: Partial<IPendingRequest> | null = null;
  try {
    pending = JSON.parse(stored) as Partial<IPendingRequest>;
  } catch {
    return { href: stored, clientId };
  }
  if (pending?.clientId !== clientId || typeof pending.href !== 'string') return null;
  return { href: pending.href, clientId, ...(typeof pending.deviceName === 'string' ? { deviceName: pending.deviceName } : {}) };
}

/** The session once its device is gone and the server gave no answer about who is there: nobody. */
function withoutAccount(session: ISession): ISession {
  return { ...session, kind: session.anonymousReadAllowed ? 'anonymous' : 'signed-out', name: null, level: null };
}

/**
 * Who a session belongs to: see `AuthenticationService.identity`.
 *
 * @param session The session.
 * @returns The identity.
 * @example identityOf(session) !== identityOf(previous)
 */
export function identityOf(session: ISession): string {
  switch (session.kind) {
    case 'user':
    case 'device':
      return `${session.kind}:${session.name ?? ''}`;
    case 'open':
      return 'open';
    default:
      return 'none';
  }
}

/** Signal K's answer about a device access request. */
interface IAccessRequestAnswer {
  href?: string;
  state?: string;
  accessRequest?: { permission?: string; token?: string };
}

/** How a device access request ended. */
export type TDeviceAccessOutcome = 'approved' | 'denied' | 'cancelled' | 'failed';
const LOGIN_STATUS_TIMEOUT_MS = 5000; // a hung server must not block the startup
const RECENT_CHECK_MS = 2000; // checks asked within this time of an answer reuse it (socket open right after startup)
const USER_LEVELS: readonly TSkUserLevel[] = ['admin', 'readwrite', 'readonly'];

const UNKNOWN_SESSION: ISession = {
  kind: 'unknown',
  name: null,
  level: null,
  anonymousReadAllowed: false,
  deviceAccessRequestsAllowed: false,
  sso: { enabled: false, autoLogin: false, loginUrl: null, providerName: null }
};

/** Shape of the device token as stored in the browser. */
interface IStoredDeviceToken {
  token: string;
  isDeviceAccessToken: boolean;
}

/**
 * Signal K session. KIP is served by the Signal K server, so a signed-in user is carried by the
 * server's httpOnly session cookie, shared with the Admin UI and the other web apps of this browser:
 * KIP never stores a password or a user token. The session state, the user's name and access
 * level come from `GET /skServer/loginStatus`.
 *
 * A display without a user can use a device access token, kept in the browser. It is sent only
 * when no user is signed in, so the two identities never mix (the server reads the cookie first
 * on REST, but the token first on the WebSocket).
 *
 * @example
 * const auth = inject(AuthenticationService);
 * if (auth.canWrite()) { saveSomething(); }
 */
@Injectable({
  providedIn: 'root'
})
export class AuthenticationService {
  private readonly http = inject(HttpClient);
  private readonly connection = inject(SignalKConnectionService);

  private readonly _session = signal<ISession>(UNKNOWN_SESSION);
  /** The current session; `unknown` until the first check. */
  public readonly session = this._session.asReadonly();

  /** The device access token kept in this browser, if any. */
  private readonly _deviceToken = signal<IDeviceAccessToken | null>(this.loadDeviceToken());

  private readonly _deviceAccessPending = signal(false);
  /** A device access request of this display waits for the administrator's answer. */
  public readonly deviceAccessPending = this._deviceAccessPending.asReadonly();
  /** Counts device access waits: a wait whose number is no longer current stops (cancelled or replaced). */
  private accessRequestRun = 0;

  public readonly isUserSession = computed(() => this._session().kind === 'user');
  public readonly isDeviceSession = computed(() => this._session().kind === 'device');
  /** A user or a device is signed in: KIP keeps its configuration on the server. */
  public readonly isSignedIn = computed(() => this.isUserSession() || this.isDeviceSession());
  /** The server's security is off: no sign-in, everyone has full access. */
  public readonly isSecurityOff = computed(() => this._session().kind === 'open');
  /** The session may do what only an administrator can (also when the server's security is off). */
  public readonly isAdmin = computed(() => this.isSecurityOff() || this._session().level === 'admin');
  /** The session may change data and save the configuration. */
  public readonly canWrite = computed(() => this.isSecurityOff() || levelCanWrite(this._session().level));
  /**
   * Who the configuration belongs to: `user:<name>`, `device:<client id>`, `open` (the server's security off)
   * or `none` (no account). A change of it is a change of identity (`identityChanged$`).
   */
  public readonly identity = computed(() => identityOf(this._session()));

  /**
   * Token for the WebSocket and for embedded web app URLs: the device token, unless a user is
   * signed in (the cookie then carries the session).
   */
  public readonly deviceTokenToSend = computed(() => this.isUserSession() ? null : this._deviceToken()?.token ?? null);

  private readonly _identityChanged$ = new Subject<void>();
  /**
   * Emits when the identity changes after the first check: someone signed in or out, here or in
   * another tab of this browser, or the session expired. The session in use belongs to the previous
   * identity: `SessionScopeService` replaces it.
   */
  public readonly identityChanged$ = this._identityChanged$.asObservable();

  // Checks can overlap (socket open and close): only the latest one may apply.
  private loginStatusCheck = 0;
  // After the first check, even one without an answer, any identity change is followed.
  private firstCheckDone = false;
  private checkInFlight: Promise<ISession> | null = null;
  private lastAnswerAt = 0;

  constructor() {
    // Back from the background: a sign-in or sign-out in another tab of this browser shows now.
    inject(AppLifecycleService).resumed$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.refreshLoginStatus());
  }

  /**
   * Asks the server who this browser is and updates the session. A check without a valid answer
   * (network, timeout, an error from the server or from a proxy or tunnel while the server restarts)
   * keeps the last known session: a short outage is not a sign-out.
   *
   * Several events ask at once (startup, socket open and close, coming back to the screen): a check
   * already under way, or answered a moment ago, serves them. `force` always asks the server.
   *
   * @param options `force`: ask even if a check just answered (after sign-in or sign-out).
   * @returns The session after the check.
   * @example await auth.refreshLoginStatus(); if (auth.isSignedIn()) { loadServerConfig(); }
   */
  public refreshLoginStatus(options: { force?: boolean } = {}): Promise<ISession> {
    if (!options.force) {
      if (this.checkInFlight) return this.checkInFlight;
      if (Date.now() - this.lastAnswerAt < RECENT_CHECK_MS) return Promise.resolve(this._session());
    }
    const check = this.checkLoginStatus();
    this.checkInFlight = check;
    void check.finally(() => {
      if (this.checkInFlight === check) this.checkInFlight = null;
    });
    return check;
  }

  private async checkLoginStatus(): Promise<ISession> {
    const check = ++this.loginStatusCheck;
    // The interceptor sends the device token with this check when no user is signed in.
    const deviceTokenSent = this.deviceTokenToSend() !== null;
    try {
      const status = await lastValueFrom(
        this.http.get<ISkLoginStatus>(this.connection.serverUrl + LOGIN_STATUS_PATH).pipe(timeout(LOGIN_STATUS_TIMEOUT_MS))
      );
      if (check === this.loginStatusCheck) {
        this.lastAnswerAt = Date.now();
        const session = this.toSession(status);
        // The server answered without the device: the token was revoked or has expired. Kept, it
        // would make every other request fail (401), even where anonymous read is allowed.
        if (deviceTokenSent && (session.kind === 'anonymous' || session.kind === 'signed-out')) {
          this.endDeviceAccess();
        }
        this.applySession(session);
      }
    } catch (error) {
      console.warn('[Authentication Service] Session check without answer; keeping the last session', error);
      // Not a device whose token is gone.
      if (check === this.loginStatusCheck && this.isDeviceSession() && !this._deviceToken()) this.applySession(withoutAccount(this._session()));
    } finally {
      if (check === this.loginStatusCheck) this.firstCheckDone = true;
    }
    return this._session();
  }

  /**
   * Signs in with a Signal K user. The server sets its session cookie in this browser, for a long
   * time ("remember me"); KIP keeps nothing.
   *
   * @param username Signal K user name.
   * @param password Its password.
   * @returns Null on success, else the server's error (`unauthorized` for a wrong user or password).
   * @example const error = await auth.login('captain', password); if (error?.reason === 'unauthorized') { … }
   */
  public async login(username: string, password: string): Promise<ISkHttpError | null> {
    const result = await skHttpRequest(this.http, 'POST', this.connection.serverUrl + LOGIN_PATH, {
      body: { username, password, rememberMe: true }
    });
    if (!result.ok) return result.error;
    await this.refreshLoginStatus({ force: true });
    return null;
  }

  /**
   * Signs the user out of this browser: the Admin UI and the other web apps of this browser too.
   * Other devices stay signed in.
   *
   * @example await auth.logout();
   */
  public async logout(): Promise<void> {
    await skHttpRequest(this.http, 'PUT', this.connection.serverUrl + LOGOUT_PATH);
    await this.refreshLoginStatus({ force: true });
  }

  /** Keeps a device access token the server approved, then checks the session again. */
  private async setDeviceAccessToken(token: string): Promise<void> {
    const deviceToken = this.toDeviceToken(token);
    if (!deviceToken) {
      console.warn('[Authentication Service] Received an expired device access token');
      return;
    }
    const stored: IStoredDeviceToken = { token, isDeviceAccessToken: true };
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify(stored));
    this._deviceToken.set(deviceToken);
    await this.refreshLoginStatus({ force: true });
  }

  /**
   * Asks the server for a device access token over HTTP, which works without an account even where the
   * server refuses anonymous read and without the WebSocket, then waits for the administrator's answer
   * (U-A4, D12 and E8 in `session-scenarios.md`). The wait survives a lost connection and, through the
   * request kept in this browser, a reload. An approved token is kept in this browser.
   * `deviceAccessPending` is true while it waits.
   *
   * @param clientId This device's id (`kipUUID`).
   * @param deviceName The name of this device: the request describes it as "KIP Device - <name>" (D20).
   * @returns How the request ended; `cancelled` after `cancelDeviceAccessRequest`.
   * @example const outcome = await auth.requestDeviceAccess(kipUUID, 'Mast');
   */
  public async requestDeviceAccess(clientId: string, deviceName: string): Promise<TDeviceAccessOutcome> {
    const run = ++this.accessRequestRun;
    this._deviceAccessPending.set(true);
    try {
      return await this.waitForDeviceAccess(clientId, deviceName, () => run !== this.accessRequestRun);
    } finally {
      if (run === this.accessRequestRun) this._deviceAccessPending.set(false);
    }
  }

  /**
   * Stops waiting for the device access request. The server keeps it until the administrator answers,
   * and the next request of this display waits on it again.
   *
   * @example auth.cancelDeviceAccessRequest();
   */
  public cancelDeviceAccessRequest(): void {
    this.accessRequestRun++;
    this._deviceAccessPending.set(false);
  }

  /**
   * The name under which this device's earlier access request still waits for the administrator. The server
   * refuses a second request while one waits, and a device cannot change it, so a new request waits on it under
   * that name (U-A4).
   *
   * @param clientId This device's id (`kipUUID`).
   * @returns The name of the waiting request; null when none waits, or when KIP does not know its name.
   * @example const waiting = await auth.waitingAccessRequestName(kipUUID);
   */
  public async waitingAccessRequestName(clientId: string): Promise<string | null> {
    const earlier = readPendingRequest(clientId);
    if (earlier?.deviceName === undefined) return null;
    return await this.pendingAccessRequest(earlier.href) ? earlier.deviceName : null;
  }

  private async waitForDeviceAccess(clientId: string, deviceName: string, cancelled: () => boolean): Promise<TDeviceAccessOutcome> {
    // A request sent earlier and still waiting is waited on again: the server refuses a second one for the same
    // display while the first waits.
    // Only a request sent under this id: a reset of the connection gives the display a new one (D18).
    const earlier = readPendingRequest(clientId);
    const href = (earlier ? await this.pendingAccessRequest(earlier.href) : null) ?? await this.sendAccessRequest(clientId, deviceName);
    if (!href) return 'failed';
    while (!cancelled()) {
      await new Promise(resolve => setTimeout(resolve, ACCESS_REQUEST_POLL_MS));
      if (cancelled()) break;
      const answer = await skHttpRequest<IAccessRequestAnswer>(this.http, 'GET', this.connection.serverUrl + href);
      if (cancelled()) break; // nobody waits for this answer any more: a token would sign the display in on its own
      if (!answer.ok) {
        // No answer: keep waiting. An answer without the request (a server restart forgets it): it failed.
        if (answer.error.reason === 'network') continue;
        localStorage.removeItem(PENDING_ACCESS_REQUEST_KEY);
        return 'failed';
      }
      if (answer.data?.state !== 'COMPLETED') continue;
      localStorage.removeItem(PENDING_ACCESS_REQUEST_KEY);
      const token = answer.data.accessRequest?.token;
      if (answer.data.accessRequest?.permission !== 'APPROVED' || !token) return 'denied';
      await this.setDeviceAccessToken(token);
      return 'approved';
    }
    return 'cancelled';
  }

  /** Sends a device access request; its address, or null when the server did not take it. */
  private async sendAccessRequest(clientId: string, deviceName: string): Promise<string | null> {
    const sent = await skHttpRequest<IAccessRequestAnswer>(this.http, 'POST', this.connection.serverUrl + ACCESS_REQUEST_PATH, {
      body: { clientId, description: accessDescription(deviceName) }
    });
    const href = sent.ok ? sent.data?.href ?? null : null;
    if (href) {
      localStorage.setItem(PENDING_ACCESS_REQUEST_KEY, JSON.stringify({ href, clientId, deviceName } satisfies IPendingRequest));
    }
    return href;
  }

  /**
   * The address of this device's earlier request when the server still has it waiting, or does not answer (as
   * the wait itself, KIP keeps it then); null otherwise.
   */
  private async pendingAccessRequest(href: string): Promise<string | null> {
    const answer = await skHttpRequest<IAccessRequestAnswer>(this.http, 'GET', this.connection.serverUrl + href, {
      timeout: PENDING_CHECK_TIMEOUT_MS
    });
    if (answer.ok ? answer.data?.state !== 'COMPLETED' : answer.error.reason === 'network') return href;
    localStorage.removeItem(PENDING_ACCESS_REQUEST_KEY);
    return null;
  }

  /**
   * Forgets the device access token of this browser, then checks the session again.
   *
   * @example await auth.removeDeviceAccessToken();
   */
  public async removeDeviceAccessToken(): Promise<void> {
    this.forgetDeviceToken();
    await this.refreshLoginStatus({ force: true });
  }

  private forgetDeviceToken(): void {
    localStorage.removeItem(DEVICE_TOKEN_KEY);
    this._deviceToken.set(null);
  }

  /**
   * True once after this display's device access ended (token refused by the server, or expired), so
   * KIP can tell the user, also after a reload. Reading it clears it.
   *
   * @returns Whether device access just ended.
   * @example if (auth.consumeDeviceAccessEnded()) toast.show('Device access ended…');
   */
  public consumeDeviceAccessEnded(): boolean {
    const ended = sessionStorage.getItem(DEVICE_ACCESS_ENDED_KEY) !== null;
    sessionStorage.removeItem(DEVICE_ACCESS_ENDED_KEY);
    return ended;
  }

  /**
   * The server refused this display's device access (for example a 401 on its configuration at startup): the token
   * is deleted, then the session is checked again. The user is told once KIP asks to sign in, or shows (E6).
   *
   * @example await auth.deviceAccessRefused();
   */
  public async deviceAccessRefused(): Promise<void> {
    this.endDeviceAccess();
    await this.refreshLoginStatus({ force: true });
  }

  /** Deletes a device token the server no longer accepts, and remembers to tell the user. */
  private endDeviceAccess(): void {
    console.warn('[Authentication Service] The device access token was refused or has expired; it is deleted');
    this.forgetDeviceToken();
    sessionStorage.setItem(DEVICE_ACCESS_ENDED_KEY, 'true');
  }

  private applySession(session: ISession): void {
    const previous = this._session();
    this._session.set(session);
    if (this.firstCheckDone && identityOf(previous) !== identityOf(session)) {
      console.log(`[Authentication Service] Identity changed: ${identityOf(previous)} → ${identityOf(session)}`);
      this._identityChanged$.next();
    }
  }

  private toSession(status: ISkLoginStatus): ISession {
    const signedIn = status?.status === 'loggedIn';
    const name = signedIn ? status?.username ?? null : null;
    const deviceId = this._deviceToken()?.deviceId;
    let kind: TSessionKind;
    if (signedIn) {
      // With a device token and no session cookie, the server answers for the device.
      kind = deviceId && name === deviceId ? 'device' : 'user';
    } else if (status?.authenticationRequired === false) {
      kind = 'open';
    } else {
      kind = status?.readOnlyAccess ? 'anonymous' : 'signed-out';
    }
    return {
      kind,
      name,
      level: signedIn ? USER_LEVELS.find(level => level === status?.userLevel) ?? null : null,
      anonymousReadAllowed: status?.readOnlyAccess === true,
      deviceAccessRequestsAllowed: status?.allowDeviceAccessRequests === true,
      sso: {
        // Without its login address, SSO cannot be offered.
        enabled: status?.oidcEnabled === true && !!status?.oidcLoginUrl,
        autoLogin: status?.oidcAutoLogin === true,
        loginUrl: status?.oidcLoginUrl ?? null,
        providerName: status?.oidcProviderName ?? null
      }
    };
  }

  private loadDeviceToken(): IDeviceAccessToken | null {
    const raw = localStorage.getItem(DEVICE_TOKEN_KEY);
    if (!raw) return null;
    try {
      const stored = JSON.parse(raw) as IStoredDeviceToken;
      // A user session token from an earlier KIP: the session cookie replaces it.
      if (!stored?.isDeviceAccessToken || !stored.token) {
        localStorage.removeItem(DEVICE_TOKEN_KEY);
        return null;
      }
      const deviceToken = this.toDeviceToken(stored.token);
      if (!deviceToken) {
        localStorage.removeItem(DEVICE_TOKEN_KEY);
        sessionStorage.setItem(DEVICE_ACCESS_ENDED_KEY, 'true');
      }
      return deviceToken;
    } catch {
      localStorage.removeItem(DEVICE_TOKEN_KEY);
      return null;
    }
  }

  /** Reads a device token's client id; null when it has expired. */
  private toDeviceToken(token: string): IDeviceAccessToken | null {
    const payload = this.decodePayload(token);
    const expiry = typeof payload?.['exp'] === 'number' ? payload['exp'] : null;
    if (expiry !== null && Math.floor(Date.now() / 1000) >= expiry) return null;
    const deviceId = typeof payload?.['device'] === 'string' ? payload['device'] : null;
    return { token, deviceId };
  }

  private decodePayload(token: string): Record<string, unknown> | null {
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(part)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

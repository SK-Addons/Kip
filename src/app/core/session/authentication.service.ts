import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject, lastValueFrom, timeout } from 'rxjs';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { skHttpRequest } from '../signalk/signalk-http-request.util';
import type { ISkHttpError, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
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
/** How long KIP waits for the answer about an earlier request: a hung server must not block KIP. */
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
  return { href: pending.href, clientId, deviceName: typeof pending.deviceName === 'string' ? pending.deviceName : undefined };
}

/** What became of an earlier request, from the server's answer about it. */
type TEarlierRequestState = 'waiting' | 'approved' | 'answered' | 'gone';

/** Signal K's answer, a 500, for a request it does not have: forgotten by a restart (E8). */
const FORGOTTEN_REQUEST = /^Unable to check request: not found$/i;

/**
 * A failure that says nothing of the request: anything but an answer that it is not there (a 404, or Signal K's
 * 500 "Unable to check request: not found"). No answer, a proxy's while Signal K restarts behind it, a rate limit:
 * KIP keeps waiting, and the user can stop.
 */
function saysNothingOfTheRequest(error: ISkHttpError): boolean {
  if (error.statusCode === 404) return false;
  return !(error.statusCode === 500 && FORGOTTEN_REQUEST.test(error.message.trim()));
}

/** As the wait itself, a server that says nothing of the request still has it. */
function earlierState(answer: ISkHttpResult<IAccessRequestAnswer>): TEarlierRequestState {
  if (!answer.ok) return saysNothingOfTheRequest(answer.error) ? 'waiting' : 'gone';
  if (answer.data?.state !== 'COMPLETED') return 'waiting';
  return answer.data.accessRequest?.permission === 'APPROVED' ? 'approved' : 'answered';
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

/** How a device access request ended, and the name of the request the administrator approved. */
export interface IDeviceAccessResult {
  outcome: TDeviceAccessOutcome;
  /** Approved: the name of the request approved, which Signal K now lists this device by (D20); else null. */
  approvedName: string | null;
}

/** A request that ended without an approval. */
const ended = (outcome: Exclude<TDeviceAccessOutcome, 'approved'>): IDeviceAccessResult => ({ outcome, approvedName: null });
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

  private readonly _requestedDeviceName = signal<string | null>(null);
  /** The name a device access request of this device carries while KIP waits for the administrator's answer. */
  public readonly requestedDeviceName = this._requestedDeviceName.asReadonly();
  /** A device access request of this device waits for the administrator's answer. */
  public readonly deviceAccessPending = computed(() => this._requestedDeviceName() !== null);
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

  /** Keeps a device access token the server approved, then checks the session again; false for an expired one. */
  private async setDeviceAccessToken(token: string): Promise<boolean> {
    const deviceToken = this.toDeviceToken(token);
    if (!deviceToken) {
      console.warn('[Authentication Service] Received an expired device access token');
      return false;
    }
    const stored: IStoredDeviceToken = { token, isDeviceAccessToken: true };
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify(stored));
    this._deviceToken.set(deviceToken);
    await this.refreshLoginStatus({ force: true });
    return true;
  }

  /**
   * Asks the server for a device access token over HTTP, which works without an account even where the
   * server refuses anonymous read and without the WebSocket, then waits for the administrator's answer
   * (U-A4, U-A6, U-A7, D12 and E8 in `session-scenarios.md`). The wait survives a lost connection and, through the
   * request kept in this browser, a reload. An approved token is kept in this browser, also by a device that already
   * has one (a new name). `requestedDeviceName` gives the name while it waits. Call it through `DeviceAccessService`,
   * which keeps the approved name (D20).
   *
   * @param clientId This device's id (`kipUUID`).
   * @param deviceName The name of this device: the request describes it as "KIP Device - <name>" (D20).
   * @returns How the request ended, `cancelled` after `cancelDeviceAccessRequest`; approved, the name of the request
   *   approved, which may be an earlier one's (U-A7).
   * @example const { outcome, approvedName } = await auth.requestDeviceAccess(kipUUID, 'Mast');
   */
  public requestDeviceAccess(clientId: string, deviceName: string): Promise<IDeviceAccessResult> {
    return this.runAccessRequest(clientId, deviceName);
  }

  /**
   * Follows again the request this device sent earlier, as `requestDeviceAccess` does, but sends none: after a reload,
   * a device with access follows its new name (U-A6). A request the server no longer has has `failed`. Call it through
   * `DeviceAccessService`, which keeps the approved name (D20).
   *
   * @param clientId This device's id (`kipUUID`).
   * @returns How the request ended, as `requestDeviceAccess`; null when this device kept no named request.
   * @example const result = await auth.followDeviceAccessRequest(kipUUID);
   */
  public async followDeviceAccessRequest(clientId: string): Promise<IDeviceAccessResult | null> {
    return readPendingRequest(clientId)?.deviceName === undefined ? null : this.runAccessRequest(clientId, null);
  }

  private async runAccessRequest(clientId: string, sendName: string | null): Promise<IDeviceAccessResult> {
    const run = ++this.accessRequestRun;
    // The name of an earlier request shows at once: it cannot change while KIP asks about it.
    this._requestedDeviceName.set(readPendingRequest(clientId)?.deviceName ?? sendName);
    try {
      return await this.waitForDeviceAccess(clientId, sendName, () => run !== this.accessRequestRun);
    } finally {
      if (run === this.accessRequestRun) this._requestedDeviceName.set(null);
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
    this._requestedDeviceName.set(null);
  }

  /**
   * The name of this device's earlier access request that a new request follows: one that still waits for the
   * administrator, or that was approved meanwhile (U-A4, U-A7). The server refuses a second request while one waits,
   * and a device cannot change it, so a new request follows it under that name.
   *
   * @param clientId This device's id (`kipUUID`).
   * @returns The name of that request; null when there is none, or when KIP does not know its name.
   * @example const earlier = await auth.waitingAccessRequestName(kipUUID);
   */
  public async waitingAccessRequestName(clientId: string): Promise<string | null> {
    const earlier = readPendingRequest(clientId);
    if (earlier?.deviceName === undefined) return null;
    const state = earlierState(await this.readAccessRequest(earlier.href));
    return state === 'waiting' || state === 'approved' ? earlier.deviceName : null;
  }

  /** Waits for the answer to the earlier request of this device, or to a new one sent under `sendName` (null: none). */
  private async waitForDeviceAccess(clientId: string, sendName: string | null, cancelled: () => boolean): Promise<IDeviceAccessResult> {
    // A request sent earlier and still waiting is waited on again, under its name: the server refuses a second one
    // for the same device while the first waits. One the admin answered meanwhile gives its answer when it was
    // approved, or when KIP sends none; denied, a new request goes (U-A7).
    // Only a request sent under this id: a reset of the connection gives the device a new one (D18).
    const earlier = readPendingRequest(clientId);
    let href: string | null = null;
    let name = sendName;
    if (earlier) {
      const answer = await this.readAccessRequest(earlier.href);
      if (cancelled()) return ended('cancelled');
      const state = earlierState(answer);
      if (state === 'approved' || (state === 'answered' && sendName === null)) {
        return this.takeAnswer(answer.ok ? answer.data : undefined, earlier.deviceName ?? null);
      }
      if (state === 'waiting') {
        href = earlier.href;
        name = earlier.deviceName ?? null;
      } else {
        localStorage.removeItem(PENDING_ACCESS_REQUEST_KEY);
        this._requestedDeviceName.set(sendName);
      }
    }
    if (!href && sendName !== null) href = await this.sendAccessRequest(clientId, sendName);
    if (!href) return ended('failed');
    while (!cancelled()) {
      await new Promise(resolve => setTimeout(resolve, ACCESS_REQUEST_POLL_MS));
      if (cancelled()) break;
      const answer = await skHttpRequest<IAccessRequestAnswer>(this.http, 'GET', this.connection.serverUrl + href);
      if (cancelled()) break; // nobody waits for this answer any more: a token would sign the display in on its own
      if (!answer.ok) {
        // No answer: keep waiting. An answer without the request (a server restart forgets it): it failed.
        if (saysNothingOfTheRequest(answer.error)) continue;
        localStorage.removeItem(PENDING_ACCESS_REQUEST_KEY);
        return ended('failed');
      }
      if (answer.data?.state !== 'COMPLETED') continue;
      return this.takeAnswer(answer.data, name);
    }
    return ended('cancelled');
  }

  /**
   * Ends a request the administrator answered: an approved one gives its token, kept in this browser, and its name to
   * this device (D20), which Signal K now lists it by.
   */
  private async takeAnswer(answer: IAccessRequestAnswer | undefined, deviceName: string | null): Promise<IDeviceAccessResult> {
    localStorage.removeItem(PENDING_ACCESS_REQUEST_KEY);
    const token = answer?.accessRequest?.token;
    if (answer?.accessRequest?.permission !== 'APPROVED' || !token) return ended('denied');
    if (!await this.setDeviceAccessToken(token)) return ended('failed');
    return { outcome: 'approved', approvedName: deviceName };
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

  /** The server's answer about an earlier request: a hung server must not block KIP. */
  private readAccessRequest(href: string): Promise<ISkHttpResult<IAccessRequestAnswer>> {
    return skHttpRequest<IAccessRequestAnswer>(this.http, 'GET', this.connection.serverUrl + href, { timeout: PENDING_CHECK_TIMEOUT_MS });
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
    // A new name waiting for approval goes with the token: an approval would sign the device in again on its own.
    this.cancelDeviceAccessRequest();
    localStorage.removeItem(DEVICE_TOKEN_KEY);
    this._deviceToken.set(null);
  }

  /**
   * True once after this display's device access ended (token refused by the server, or expired), so
   * KIP can tell the user, also after a reload. Reading it clears it.
   *
   * @returns Whether device access just ended.
   * @example if (auth.consumeDeviceAccessEnded()) toast.announce('Device access ended…');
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

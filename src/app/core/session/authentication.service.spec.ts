import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationService, needsSignInPage } from './authentication.service';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import type { ISkLoginStatus, TSessionKind, TSkUserLevel } from '../interfaces/signalk-auth.interfaces';

const SERVER = 'http://boat.local:3000';
const STATUS_URL = `${SERVER}/skServer/loginStatus`;

/** Lets the pending promise callbacks run, so the next request is sent. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/** A JWT with the given payload (signature not checked by KIP). */
const jwt = (payload: Record<string, unknown>): string => `h.${btoa(JSON.stringify(payload))}.s`;
/** Stores a device access token as KIP keeps it. */
const storeDeviceToken = (token: string): void =>
  localStorage.setItem('authorization_token', JSON.stringify({ token, isDeviceAccessToken: true }));

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let httpMock: HttpTestingController;
  let resumed$: Subject<unknown>;

  const create = (): void => {
    resumed$ = new Subject();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SignalKConnectionService, useValue: { serverUrl: SERVER } },
        { provide: AppLifecycleService, useValue: { resumed$ } }
      ]
    });
    service = TestBed.inject(AuthenticationService);
    httpMock = TestBed.inject(HttpTestingController);
  };

  const answerStatus = async (status: ISkLoginStatus): Promise<void> => {
    const checking = service.refreshLoginStatus({ force: true });
    httpMock.expectOne(STATUS_URL).flush(status);
    await checking;
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('session from loginStatus', () => {
    beforeEach(create);

    it('D13 offers SSO only when the server gives its login address', async () => {
      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, oidcEnabled: true, oidcAutoLogin: true, oidcProviderName: 'SSO' });
      expect(service.session().sso.enabled).toBe(false);

      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, oidcEnabled: true, oidcLoginUrl: '/signalk/v1/auth/oidc/login' });
      expect(service.session().sso).toMatchObject({ enabled: true, loginUrl: '/signalk/v1/auth/oidc/login' });
    });

    it('reads a signed-in user, its level, and what it may do', async () => {
      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'admin', authenticationRequired: true });

      expect(service.session()).toMatchObject({ kind: 'user', name: 'captain', level: 'admin' });
      expect(service.isSignedIn()).toBe(true);
      expect(service.isAdmin()).toBe(true);
      expect(service.canWrite()).toBe(true);
    });

    it('names the identity the configuration belongs to', async () => {
      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'admin', authenticationRequired: true });
      expect(service.identity()).toBe('user:captain');

      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, readOnlyAccess: true });
      expect(service.identity()).toBe('none');

      await answerStatus({ status: 'notLoggedIn', authenticationRequired: false });
      expect(service.identity()).toBe('open');
    });

    it('tells a read-only user it cannot write', async () => {
      await answerStatus({ status: 'loggedIn', username: 'crew', userLevel: 'readonly', authenticationRequired: true });

      expect(service.canWrite()).toBe(false);
      expect(service.isAdmin()).toBe(false);
    });

    it('tells anonymous read, sign-in required and security off apart', async () => {
      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, readOnlyAccess: true });
      expect(service.session().kind).toBe('anonymous');

      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, readOnlyAccess: false });
      expect(service.session().kind).toBe('signed-out');

      await answerStatus({ status: 'notLoggedIn', authenticationRequired: false });
      expect(service.session().kind).toBe('open');
      expect(service.canWrite()).toBe(true);
      expect(service.isAdmin()).toBe(true);
    });

    it('E2 keeps the last session when the server does not answer', async () => {
      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'readwrite' });

      const checking = service.refreshLoginStatus({ force: true });
      httpMock.expectOne(STATUS_URL).error(new ProgressEvent('error'), { status: 0 });
      await checking;

      expect(service.session()).toMatchObject({ kind: 'user', name: 'captain' });
    });

    it('E2 keeps the last session when a proxy or the restarting server answers with an error', async () => {
      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'readwrite' });

      const checking = service.refreshLoginStatus({ force: true });
      httpMock.expectOne(STATUS_URL).flush('Bad Gateway', { status: 502, statusText: 'Bad Gateway' });
      await checking;

      expect(service.session()).toMatchObject({ kind: 'user', name: 'captain' });
    });

    it('tells a change of identity when the first check got no answer and a later one finds a user', async () => {
      let changes = 0;
      service.identityChanged$.subscribe(() => changes++);

      const checking = service.refreshLoginStatus({ force: true });
      httpMock.expectOne(STATUS_URL).error(new ProgressEvent('error'), { status: 0 });
      await checking;
      expect(service.session().kind).toBe('unknown');

      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'admin' });
      expect(changes).toBe(1);
    });

    it('serves several asks at once, and one just after an answer, with a single request', async () => {
      const first = service.refreshLoginStatus();
      const second = service.refreshLoginStatus();
      httpMock.expectOne(STATUS_URL).flush({ status: 'loggedIn', username: 'captain', userLevel: 'admin' });
      await Promise.all([first, second]);

      await service.refreshLoginStatus();
      httpMock.expectNone(STATUS_URL);
      expect(service.session().name).toBe('captain');
    });

    it('applies only the latest check when two overlap', async () => {
      const older = service.refreshLoginStatus({ force: true });
      const newer = service.refreshLoginStatus({ force: true });
      const [first, second] = httpMock.match(STATUS_URL);
      second.flush({ status: 'loggedIn', username: 'captain', userLevel: 'admin' });
      first.flush({ status: 'notLoggedIn', authenticationRequired: true });
      await Promise.all([older, newer]);

      expect(service.session().name).toBe('captain');
    });

    it('E4 reports an identity change after the first check, not at the first one', async () => {
      let changes = 0;
      service.identityChanged$.subscribe(() => changes++);

      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, readOnlyAccess: true });
      await answerStatus({ status: 'notLoggedIn', authenticationRequired: true, readOnlyAccess: true });
      expect(changes).toBe(0);

      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'admin' });
      await answerStatus({ status: 'loggedIn', username: 'mate', userLevel: 'admin' });
      expect(changes).toBe(2);
    });

    it('E3 checks the session again when KIP comes back to the screen', () => {
      resumed$.next({ hiddenForMs: 1000 });
      httpMock.expectOne(STATUS_URL).flush({ status: 'notLoggedIn', authenticationRequired: true });
    });
  });

  describe('sign in and out', () => {
    beforeEach(create);

    it('signs in with remember me and keeps no password', async () => {
      const signingIn = service.login('captain', 'secret');
      const login = httpMock.expectOne(`${SERVER}/signalk/v1/auth/login`);
      expect(login.request.body).toEqual({ username: 'captain', password: 'secret', rememberMe: true });
      login.flush({ token: 'user-token' });
      await settle();
      httpMock.expectOne(STATUS_URL).flush({ status: 'loggedIn', username: 'captain', userLevel: 'admin' });

      expect(await signingIn).toBeNull();
      expect(service.isUserSession()).toBe(true);
      expect(JSON.stringify(localStorage)).not.toContain('secret');
      expect(JSON.stringify(localStorage)).not.toContain('user-token');
    });

    it('returns the server refusal for a wrong password', async () => {
      const signingIn = service.login('captain', 'wrong');
      httpMock.expectOne(`${SERVER}/signalk/v1/auth/login`).flush('Invalid username/password', { status: 401, statusText: 'Unauthorized' });

      expect((await signingIn)?.reason).toBe('unauthorized');
    });
  });

  describe('device access token', () => {
    it('D4 sends the device token only while no user is signed in', async () => {
      const token = jwt({ device: 'kip-uuid' });
      storeDeviceToken(token);
      create();

      await answerStatus({ status: 'loggedIn', username: 'kip-uuid', userLevel: 'readwrite' });

      expect(service.session().kind).toBe('device');
      expect(service.deviceTokenToSend()).toBe(token);

      await answerStatus({ status: 'loggedIn', username: 'captain', userLevel: 'admin' });
      expect(service.session().kind).toBe('user');
      expect(service.deviceTokenToSend()).toBeNull();
    });

    it('drops a user session token left by an earlier KIP, and keeps a device token', () => {
      localStorage.setItem('authorization_token', JSON.stringify({ token: 'old-user', expiry: null, isDeviceAccessToken: false }));
      create();
      expect(service.deviceTokenToSend()).toBeNull();
      expect(localStorage.getItem('authorization_token')).toBeNull();

      TestBed.resetTestingModule();
      const token = jwt({ device: 'kip-uuid' });
      storeDeviceToken(token);
      create();
      expect(service.deviceTokenToSend()).toBe(token);
      expect(service.consumeDeviceAccessEnded()).toBe(false);
    });

    it.each([
      ['anonymous read allowed', { status: 'notLoggedIn', readOnlyAccess: true }],
      ['sign-in required', { status: 'notLoggedIn', readOnlyAccess: false }]
    ] as const)('E6 deletes a token the server no longer accepts (%s) and tells the user once', async (_case, status) => {
      const token = jwt({ device: 'kip-uuid' });
      storeDeviceToken(token);
      create();

      await answerStatus(status);

      expect(service.deviceTokenToSend()).toBeNull();
      expect(localStorage.getItem('authorization_token')).toBeNull();
      expect(service.consumeDeviceAccessEnded()).toBe(true);
      expect(service.consumeDeviceAccessEnded()).toBe(false);
    });

    it('E6 keeps the token when the check gets no answer', async () => {
      const token = jwt({ device: 'kip-uuid' });
      storeDeviceToken(token);
      create();

      const checking = service.refreshLoginStatus({ force: true });
      httpMock.expectOne(STATUS_URL).flush('Bad gateway', { status: 502, statusText: 'Bad Gateway' });
      await checking;

      expect(service.deviceTokenToSend()).toBe(token);
      expect(service.consumeDeviceAccessEnded()).toBe(false);
    });

    it.each([
      ['answers for the user of this browser', { status: 'loggedIn', username: 'skipper', userLevel: 'admin' }, 'user'],
      ['gives no answer', null, 'signed-out']
    ] as const)('E6 a refused device is one no more, even when the server %s', async (_case, status, kind) => {
      storeDeviceToken(jwt({ device: 'kip-uuid' }));
      create();
      await answerStatus({ status: 'loggedIn', username: 'kip-uuid', userLevel: 'readwrite', readOnlyAccess: false });
      expect(service.isDeviceSession()).toBe(true);

      const refused = service.deviceAccessRefused();
      const check = httpMock.expectOne(STATUS_URL);
      if (status) check.flush(status);
      else check.flush('Bad gateway', { status: 502, statusText: 'Bad Gateway' });
      await refused;

      expect(service.session().kind).toBe(kind);
      expect(service.consumeDeviceAccessEnded()).toBe(true);
    });

    describe('D12 request over HTTP', () => {
      const REQUESTS_URL = `${SERVER}/signalk/v1/access/requests`;
      const POLL_URL = `${SERVER}/signalk/v1/requests/r-1`;

      beforeEach(() => vi.useFakeTimers());
      afterEach(() => {
        vi.useRealTimers();
        localStorage.removeItem('kipDeviceAccessRequest');
      });

      const send = () => {
        create();
        const outcome = service.requestDeviceAccess('kip-uuid', 'Mast');
        const post = httpMock.expectOne(REQUESTS_URL);
        expect(post.request.body).toEqual({ clientId: 'kip-uuid', description: 'KIP Device - Mast' });
        post.flush({ state: 'PENDING', href: '/signalk/v1/requests/r-1' }, { status: 202, statusText: 'Accepted' });
        return outcome;
      };
      const answer = async (body: object): Promise<void> => {
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush(body);
      };

      it('keeps the token once the administrator approves', async () => {
        const token = jwt({ device: 'kip-uuid' });
        const outcome = send();
        expect(service.deviceAccessPending()).toBe(true);
        await answer({ state: 'PENDING' });
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'APPROVED', token } });
        await vi.advanceTimersByTimeAsync(0);
        httpMock.expectOne(STATUS_URL).flush({ status: 'loggedIn', username: 'kip-uuid', userLevel: 'readwrite' });
        // Approved means signed in: the session is checked first.
        expect(await outcome).toEqual({ outcome: 'approved', approvedName: 'Mast' });
        expect(service.isDeviceSession()).toBe(true);
        expect(service.deviceAccessPending()).toBe(false);
        expect(service.deviceTokenToSend()).toBe(token);
      });

      it('E7 reports a denied request', async () => {
        const outcome = send();
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await outcome).outcome).toBe('denied');
        expect(service.deviceTokenToSend()).toBeNull();
      });

      it('E8 fails when the server no longer has the request (a restart forgets it)', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });
        expect((await outcome).outcome).toBe('failed');
      });

      it('E8 keeps waiting on the same request while the server does not answer', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).error(new ProgressEvent('error'), { status: 0 });
        expect(service.deviceAccessPending()).toBe(true);
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await outcome).outcome).toBe('denied');
        httpMock.expectNone(REQUESTS_URL);
      });

      it('waits again on an earlier request that still waits, instead of sending a second one', async () => {
        const first = send();
        service.cancelDeviceAccessRequest();
        await vi.advanceTimersByTimeAsync(2000);
        expect((await first).outcome).toBe('cancelled');

        const again = service.requestDeviceAccess('kip-uuid', 'Mast');
        httpMock.expectOne(POLL_URL).flush({ state: 'PENDING' });
        await vi.advanceTimersByTimeAsync(0);
        httpMock.expectNone(REQUESTS_URL);
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await again).outcome).toBe('denied');
      });

      it('U-A4 gives the name of an earlier request that still waits, and none once it is answered', async () => {
        const first = send();
        service.cancelDeviceAccessRequest();
        await vi.advanceTimersByTimeAsync(2000);
        expect((await first).outcome).toBe('cancelled');

        const waiting = service.waitingAccessRequestName('kip-uuid');
        httpMock.expectOne(POLL_URL).flush({ state: 'PENDING' });
        expect(await waiting).toBe('Mast');

        const answered = service.waitingAccessRequestName('kip-uuid');
        httpMock.expectOne(POLL_URL).flush({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect(await answered).toBeNull();
      });

      it('E8 fails when Signal K answers that it forgot the request: a 500 "not found" after a restart', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush('Unable to check request: not found', { status: 500, statusText: 'Internal Server Error' });
        expect((await outcome).outcome).toBe('failed');
      });

      it('E8 keeps waiting through a rate limit, or a proxy that says a service is not found', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush('Too many requests', { status: 429, statusText: 'Too Many Requests' });
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush('Service not found', { status: 503, statusText: 'Service Unavailable' });
        expect(service.deviceAccessPending()).toBe(true);
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await outcome).outcome).toBe('denied');
      });

      it('E8 keeps waiting through another server error', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush('Unable to check request: busy', { status: 500, statusText: 'Internal Server Error' });
        expect(service.deviceAccessPending()).toBe(true);
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await outcome).outcome).toBe('denied');
      });

      it('E8 keeps waiting while a proxy answers for Signal K as it restarts', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        httpMock.expectOne(POLL_URL).flush({ message: 'Bad Gateway' }, { status: 502, statusText: 'Bad Gateway' });
        expect(service.deviceAccessPending()).toBe(true);
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await outcome).outcome).toBe('denied');
      });

      it('U-A4 E8 keeps the name of an earlier request while the server does not answer', async () => {
        const first = send();
        service.cancelDeviceAccessRequest();
        await vi.advanceTimersByTimeAsync(2000);
        expect((await first).outcome).toBe('cancelled');

        const waiting = service.waitingAccessRequestName('kip-uuid');
        httpMock.expectOne(POLL_URL).error(new ProgressEvent('error'), { status: 0 });
        expect(await waiting).toBe('Mast');
      });

      it('U-A4 D18 knows of no waiting request without one, nor for another id', async () => {
        create();
        expect(await service.waitingAccessRequestName('kip-uuid')).toBeNull();
        localStorage.setItem('kipDeviceAccessRequest', JSON.stringify({ href: '/signalk/v1/requests/r-1', clientId: 'kip-old', deviceName: 'Mast' }));
        expect(await service.waitingAccessRequestName('kip-uuid')).toBeNull();
        httpMock.expectNone(POLL_URL);
      });

      it('U-A4 U-A6 gives the name the request waits with: the earlier one\'s when it waits on it', async () => {
        const first = send();
        expect(service.requestedDeviceName()).toBe('Mast');
        service.cancelDeviceAccessRequest();
        expect(service.requestedDeviceName()).toBeNull();
        await vi.advanceTimersByTimeAsync(2000);
        expect((await first).outcome).toBe('cancelled');

        void service.requestDeviceAccess('kip-uuid', 'Helm');
        httpMock.expectOne(POLL_URL).flush({ state: 'PENDING' });
        await vi.advanceTimersByTimeAsync(0);
        expect(service.requestedDeviceName()).toBe('Mast');
        service.cancelDeviceAccessRequest();
      });

      it('U-A7 takes the token of an earlier request approved while KIP did not wait, without sending a new one', async () => {
        const token = jwt({ device: 'kip-uuid' });
        const first = send();
        service.cancelDeviceAccessRequest();
        await vi.advanceTimersByTimeAsync(2000);
        expect((await first).outcome).toBe('cancelled');

        const again = service.requestDeviceAccess('kip-uuid', 'Deck');
        httpMock.expectOne(POLL_URL).flush({ state: 'COMPLETED', accessRequest: { permission: 'APPROVED', token } });
        await vi.advanceTimersByTimeAsync(0);
        httpMock.expectOne(STATUS_URL).flush({ status: 'loggedIn', username: 'kip-uuid', userLevel: 'readwrite' });

        // Signal K lists the device by the name of the request it approved.
        expect(await again).toEqual({ outcome: 'approved', approvedName: 'Mast' });
        expect(service.deviceTokenToSend()).toBe(token);
        httpMock.expectNone(REQUESTS_URL);
      });

      it('U-A6 follows again the request kept in this browser, without sending one: denied meanwhile, or forgotten', async () => {
        create();
        expect(await service.followDeviceAccessRequest('kip-uuid')).toBeNull();

        const keep = () => localStorage.setItem('kipDeviceAccessRequest',
          JSON.stringify({ href: '/signalk/v1/requests/r-1', clientId: 'kip-uuid', deviceName: 'Helm' }));
        keep();
        const denied = service.followDeviceAccessRequest('kip-uuid');
        expect(service.requestedDeviceName()).toBe('Helm');
        httpMock.expectOne(POLL_URL).flush({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        expect((await denied)?.outcome).toBe('denied');

        keep();
        const forgotten = service.followDeviceAccessRequest('kip-uuid');
        httpMock.expectOne(POLL_URL).flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });
        expect((await forgotten)?.outcome).toBe('failed');
        httpMock.expectNone(REQUESTS_URL);
      });

      it('fails on an expired token, and gives the device no new name', async () => {
        const outcome = send();
        await answer({ state: 'COMPLETED', accessRequest: { permission: 'APPROVED', token: jwt({ device: 'kip-uuid', exp: 1 }) } });

        expect(await outcome).toEqual({ outcome: 'failed', approvedName: null });
      });

      it('U-A7 sends a new request when the earlier one was denied while KIP did not wait', async () => {
        const first = send();
        service.cancelDeviceAccessRequest();
        await vi.advanceTimersByTimeAsync(2000);
        expect((await first).outcome).toBe('cancelled');

        void service.requestDeviceAccess('kip-uuid', 'Mast');
        httpMock.expectOne(POLL_URL).flush({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } });
        await vi.advanceTimersByTimeAsync(0);

        expect(httpMock.expectOne(REQUESTS_URL).request.body).toEqual({ clientId: 'kip-uuid', description: 'KIP Device - Mast' });
        service.cancelDeviceAccessRequest();
      });

      it('U-A6 stops waiting for a new name when device access is removed: an approval would sign the device in again', async () => {
        const outcome = send();
        const removed = service.removeDeviceAccessToken();
        expect(service.deviceAccessPending()).toBe(false);
        httpMock.expectOne(STATUS_URL).flush({ status: 'notLoggedIn' });
        await removed;
        await vi.advanceTimersByTimeAsync(2000);

        expect((await outcome).outcome).toBe('cancelled');
        httpMock.expectNone(POLL_URL);
      });

      it('D18 sends a new request under a new id, instead of waiting on one sent under the old id', async () => {
        create();
        const old = service.requestDeviceAccess('kip-uuid', 'Mast');
        const post = httpMock.expectOne(REQUESTS_URL);
        // A reset while the request is being sent.
        service.cancelDeviceAccessRequest();
        post.flush({ state: 'PENDING', href: '/signalk/v1/requests/r-1' }, { status: 202, statusText: 'Accepted' });
        expect((await old).outcome).toBe('cancelled');

        void service.requestDeviceAccess('kip-new', 'Mast');
        await vi.advanceTimersByTimeAsync(0);
        expect(httpMock.expectOne(REQUESTS_URL).request.body).toEqual({ clientId: 'kip-new', description: 'KIP Device - Mast' });
        httpMock.expectNone(POLL_URL);
        service.cancelDeviceAccessRequest();
      });

      it('stops waiting when cancelled', async () => {
        const outcome = send();
        service.cancelDeviceAccessRequest();
        expect(service.deviceAccessPending()).toBe(false);
        await vi.advanceTimersByTimeAsync(2000);
        expect((await outcome).outcome).toBe('cancelled');
      });

      it('keeps no token that arrives once cancelled: the display would sign in on its own', async () => {
        const outcome = send();
        await vi.advanceTimersByTimeAsync(2000);
        const poll = httpMock.expectOne(POLL_URL);

        service.cancelDeviceAccessRequest();
        poll.flush({ state: 'COMPLETED', accessRequest: { permission: 'APPROVED', token: jwt({ device: 'kip-uuid' }) } });

        expect((await outcome).outcome).toBe('cancelled');
        expect(service.deviceTokenToSend()).toBeNull();
      });
    });

    it('E6 deletes an expired token at startup and tells the user', () => {
      const token = jwt({ device: 'kip-uuid', exp: Math.floor(Date.now() / 1000) - 60 });
      storeDeviceToken(token);
      create();

      expect(service.deviceTokenToSend()).toBeNull();
      expect(service.consumeDeviceAccessEnded()).toBe(true);
    });
  });
});

describe('needsSignInPage: sign-in page at start (session-scenarios.md, section 3)', () => {
  const COMBINATIONS: { id: string; who: string; kind: TSessionKind; level: TSkUserLevel | null; expected: boolean; notExpected: boolean }[] = [
    { id: 'C1', who: 'anyone, security off', kind: 'open', level: null, expected: false, notExpected: false },
    { id: 'C2', who: 'P1 admin', kind: 'user', level: 'admin', expected: false, notExpected: false },
    { id: 'C3', who: 'P3 read-only account', kind: 'user', level: 'readonly', expected: false, notExpected: false },
    { id: 'C4', who: 'P4 without an account, anonymous read allowed', kind: 'anonymous', level: null, expected: true, notExpected: false },
    { id: 'C5', who: 'nobody, sign-in required', kind: 'signed-out', level: null, expected: true, notExpected: true },
    { id: 'C6', who: 'P5 read/write device', kind: 'device', level: 'readwrite', expected: false, notExpected: false },
    { id: 'C7', who: 'P5 read-only device', kind: 'device', level: 'readonly', expected: false, notExpected: false }
  ];

  it.each(COMBINATIONS)('$id $who', ({ kind, level, expected, notExpected }) => {
    const session = sessionOf(kind, { level });
    expect(needsSignInPage(session, true)).toBe(expected);
    expect(needsSignInPage(session, false)).toBe(notExpected);
  });
});

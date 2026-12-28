import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from './application-data-api-client.service';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';

const BASE = 'http://boat/signalk/v1/applicationData/';

describe('ApplicationDataApiClientService', () => {
  let client: ApplicationDataApiClientService;
  let http: HttpTestingController;
  let endpoint$: BehaviorSubject<{ operation: number; httpServiceUrl: string | null }>;
  let isSignedIn: ReturnType<typeof signal<boolean>>;
  let identity: ReturnType<typeof signal<string>>;

  beforeEach(() => {
    endpoint$ = new BehaviorSubject<{ operation: number; httpServiceUrl: string | null }>({ operation: 2, httpServiceUrl: 'http://boat/signalk/v1/api/' });
    isSignedIn = signal(true);
    identity = signal('user:skipper');
    TestBed.configureTestingModule({
      providers: [
        { provide: SignalKConnectionService, useValue: { serverServiceEndpoint$: endpoint$ } },
        { provide: AuthenticationService, useValue: { isSignedIn, identity } }
      ]
    });
    client = TestBed.inject(ApplicationDataApiClientService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads beside the v1 API, for KIP', async () => {
    const reading = client.read('user', 13, 'default');

    http.expectOne({ method: 'GET', url: `${BASE}user/kip/13/default` }).flush({ app: {} });

    expect(await reading).toEqual({ ok: true, statusCode: 200, data: { app: {} } });
  });

  it('lists the keys of a file', async () => {
    const listing = client.listKeys('global', 13);

    http.expectOne(req => req.urlWithParams === `${BASE}global/kip/13?keys=true`).flush(['defaultConfigTemplate']);

    expect(await listing).toMatchObject({ ok: true, data: ['defaultConfigTemplate'] });
  });

  it('sends no request before the server is discovered', async () => {
    endpoint$.next({ operation: 0, httpServiceUrl: null });

    expect(await client.read('user', 13)).toMatchObject({ ok: false, error: { reason: 'no-endpoint' } });
  });

  it('is ready once the server is discovered and someone is signed in', () => {
    expect(client.ready()).toBe(true);

    isSignedIn.set(false);

    expect(client.ready()).toBe(false);
  });

  it('sends a write only when the previous one has finished, a whole replace included', async () => {
    const first = client.patch('user', 13, [{ op: 'add', path: '/default/app/autoNightMode', value: true }]);
    const second = client.write('user', 13, 'default', { app: {} });
    await Promise.resolve();

    const patch = http.expectOne(`${BASE}user/kip/13`);
    http.expectNone(`${BASE}user/kip/13/default`);
    patch.flush(null);
    await first;

    http.expectOne({ method: 'POST', url: `${BASE}user/kip/13/default` }).flush(null);
    expect(await second).toMatchObject({ ok: true });
  });

  it('keeps sending after a refused write', async () => {
    const refused = client.patch('user', 13, [{ op: 'remove', path: '/missing' }]);
    const next = client.patch('user', 13, [{ op: 'add', path: '/x', value: 1 }]);
    await Promise.resolve();

    http.expectOne(`${BASE}user/kip/13`).flush('Patch test failed', { status: 409, statusText: 'Conflict' });
    expect(await refused).toMatchObject({ ok: false, error: { statusCode: 409, message: 'Patch test failed' } });

    http.expectOne(`${BASE}user/kip/13`).flush(null);
    expect(await next).toMatchObject({ ok: true });
  });

  it('aborts a write the server does not answer within 30 s, so the next one can leave', async () => {
    const write = client.patch('user', 13, [{ op: 'add', path: '/a', value: 1 }]);
    await Promise.resolve();

    const request = http.expectOne(`${BASE}user/kip/13`);
    expect(request.request.timeout).toBe(30_000);
    request.flush(null);
    await write;
  });

  it('gives what does not exist as not found, logged as an answer that says whose folder was read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const reading = client.read('user', 13, 'default');

    http.expectOne(`${BASE}user/kip/13/default`).flush('', { status: 404, statusText: 'Not Found' });

    expect(await reading).toMatchObject({ ok: false, error: { reason: 'not-found', statusCode: 404 } });
    expect(warn).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledWith(expect.stringContaining('nothing there for user:skipper'));
    vi.restoreAllMocks();
  });

  it('drops the writes still waiting when the identity changes', async () => {
    const sent = client.patch('user', 13, [{ op: 'add', path: '/a', value: 1 }]);
    const waiting = client.patch('user', 13, [{ op: 'add', path: '/b', value: 2 }]);
    await Promise.resolve();

    identity.set('user:crew');
    http.expectOne(`${BASE}user/kip/13`).flush(null);

    expect(await sent).toMatchObject({ ok: true });
    expect(await waiting).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
  });

  it('CF-P3 reads and writes nothing once the session it was created for is over', async () => {
    identity.set('user:crew');

    expect(await client.read('user', 13, 'activeProfile')).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
    expect(await client.listKeys('user', 13, 'profiles')).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
    expect(await client.patch('user', 13, [{ op: 'add', path: '/a', value: 1 }])).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
    http.expectNone(() => true);
  });

  it('drops the writes still waiting when it is destroyed', async () => {
    const sent = client.patch('user', 13, [{ op: 'add', path: '/a', value: 1 }]);
    const waiting = client.patch('user', 13, [{ op: 'add', path: '/b', value: 2 }]);
    await Promise.resolve();

    const request = http.expectOne(`${BASE}user/kip/13`);
    TestBed.resetTestingModule();
    request.flush(null);

    expect(await sent).toMatchObject({ ok: true });
    expect(await waiting).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
  });

  it('waits until it is ready, or gives up after the timeout', async () => {
    isSignedIn.set(false);
    const waiting = client.waitUntilReady(1000);

    isSignedIn.set(true);
    TestBed.tick();

    expect(await waiting).toBe(true);

    isSignedIn.set(false);
    vi.useFakeTimers();
    const givingUp = client.waitUntilReady(1000);
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    expect(await givingUp).toBe(false);
  });
});

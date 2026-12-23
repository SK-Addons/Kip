import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISignalKNotification, States } from '../interfaces/signalk-interfaces';
import { NotificationsApiClientService, notificationActions } from './notifications-api-client.service';
import { IEndpointStatus, SignalKConnectionService } from '../signalk/signalk-connection.service';

const API = 'http://boat:3000/signalk/v2/api/notifications';
const ID = 'a987be59-d26f-46db-afeb-83987b837a8f';

describe('NotificationsApiClientService', () => {
  let client: NotificationsApiClientService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const endpoint$ = new BehaviorSubject<IEndpointStatus>({
      operation: 2,
      message: 'Connected',
      serverDescription: 'signalk-server 2.38.2',
      httpServiceUrl: 'http://boat:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://boat:3000/signalk/v1/stream'
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SignalKConnectionService, useValue: { serverServiceEndpoint$: endpoint$ } }
      ]
    });
    client = TestBed.inject(NotificationsApiClientService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('sends each action by id to its Notifications API route', async () => {
    const calls: [() => Promise<unknown>, string, string][] = [
      [() => client.silence(ID), 'POST', `${API}/${ID}/silence`],
      [() => client.acknowledge(ID), 'POST', `${API}/${ID}/acknowledge`],
      [() => client.clear(ID), 'DELETE', `${API}/${ID}`]
    ];
    for (const [call, method, url] of calls) {
      const result = call();
      httpMock.expectOne(r => r.method === method && r.url === url).flush({ state: 'COMPLETED', statusCode: 200 });
      expect(await result).toMatchObject({ ok: true });
    }
  });

  it('keeps the server message when an action is refused', async () => {
    const result = client.clear(ID);
    httpMock.expectOne(`${API}/${ID}`)
      .flush({ state: 'FAILED', statusCode: 400, message: 'Alarm cannot be cleared!' }, { status: 400, statusText: 'Bad Request' });

    expect(await result).toMatchObject({ ok: false, error: { reason: 'invalid', message: 'Alarm cannot be cleared!' } });
  });
});

describe('notificationActions', () => {
  const base: ISignalKNotification = { state: States.Alarm, method: ['visual', 'sound'], message: 'High temp', timestamp: '2026-12-20T10:00:00.000Z' };
  const status = { silenced: false, acknowledged: false, canSilence: true, canAcknowledge: true, canClear: false };

  it('allows nothing without an id (server without notification management)', () => {
    expect(notificationActions({ ...base, status })).toEqual({ silence: false, acknowledge: false, clear: false });
    expect(notificationActions(undefined)).toEqual({ silence: false, acknowledge: false, clear: false });
  });

  it('follows the status the server sends', () => {
    expect(notificationActions({ ...base, id: ID, status })).toEqual({ silence: true, acknowledge: true, clear: false });
    expect(notificationActions({ ...base, id: ID, status: { ...status, silenced: true } })).toEqual({ silence: false, acknowledge: true, clear: false });
    expect(notificationActions({ ...base, id: ID, status: { ...status, acknowledged: true } })).toEqual({ silence: false, acknowledge: false, clear: false });
    expect(notificationActions({ ...base, id: ID, status: { ...status, canSilence: false, canClear: true } })).toEqual({ silence: false, acknowledge: true, clear: true });
  });
});

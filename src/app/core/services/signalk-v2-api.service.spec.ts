import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IEndpointStatus, SignalKConnectionService } from './signalk-connection.service';
import { SignalKV2ApiService } from './signalk-v2-api.service';

const DISCONNECTED: IEndpointStatus = {
  operation: 0,
  message: 'Not connected',
  serverDescription: null,
  httpServiceUrl: null,
  WsServiceUrl: null,
};

function connected(httpServiceUrl = 'http://boat:3000/signalk/v1/api/'): IEndpointStatus {
  return {
    operation: 2,
    message: 'Connected',
    serverDescription: 'signalk-server 2.38.2',
    httpServiceUrl,
    WsServiceUrl: 'ws://boat:3000/signalk/v1/stream',
  };
}

describe('SignalKV2ApiService', () => {
  let service: SignalKV2ApiService;
  let httpMock: HttpTestingController;
  let endpoint$: BehaviorSubject<IEndpointStatus>;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    endpoint$ = new BehaviorSubject<IEndpointStatus>(DISCONNECTED);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SignalKConnectionService, useValue: { serverServiceEndpoint$: endpoint$ } },
      ],
    });
    service = TestBed.inject(SignalKV2ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  describe('base URL', () => {
    it('is null when not connected', () => {
      expect(service.baseUrl()).toBeNull();
      expect(service.url('history/values')).toBeNull();
    });

    it('sits beside the v1 URL from discovery, with a trailing slash', () => {
      endpoint$.next(connected());
      expect(service.baseUrl()).toBe('http://boat:3000/signalk/v2/api/');
      expect(service.url('/vessels/self/autopilots')).toBe('http://boat:3000/signalk/v2/api/vessels/self/autopilots');
    });

    it('keeps a proxy path when it derives the v2 URL', () => {
      endpoint$.next(connected('https://kip.example/sk/signalk/v1/api'));
      expect(service.baseUrl()).toBe('https://kip.example/sk/signalk/v2/api/');
    });

    it('resolves a relative v1 URL against the page', () => {
      endpoint$.next(connected('/signalk/v1/api/'));
      expect(service.baseUrl()).toBe(`${window.location.origin}/signalk/v2/api/`);
    });

    it('is null for a v1 URL that does not end in /v1/api/', () => {
      endpoint$.next(connected('http://boat:3000/custom/'));
      expect(service.baseUrl()).toBeNull();
    });

    it('follows a new endpoint', () => {
      endpoint$.next(connected());
      endpoint$.next(connected('https://kip.example/sk/signalk/v1/api/'));
      expect(service.url('notifications')).toBe('https://kip.example/sk/signalk/v2/api/notifications');
    });
  });

  describe('a status object filled in place and sent again', () => {
    // SignalKConnectionService sends "Connecting..." and later sends the same object, filled by discovery.
    it('still picks up the v1 URL', () => {
      const status: IEndpointStatus = { ...DISCONNECTED, operation: 1, message: 'Connecting...' };
      endpoint$.next(status);
      expect(service.baseUrl()).toBeNull();

      Object.assign(status, connected());
      endpoint$.next(status);
      expect(service.baseUrl()).toBe('http://boat:3000/signalk/v2/api/');
    });

    it('loads /features again for the new connection', async () => {
      const FEATURES_URL = 'http://boat:3000/signalk/v2/features';
      const status = connected();
      endpoint$.next(status);
      const first = service.getApis();
      httpMock.expectOne(FEATURES_URL).flush({ apis: ['history'], plugins: [] });
      await first;

      Object.assign(status, { operation: 1, message: 'Connecting...' });
      endpoint$.next(status);
      Object.assign(status, { operation: 2, message: 'Connected' });
      endpoint$.next(status);
      const second = service.getApis();
      httpMock.expectOne(FEATURES_URL).flush({ apis: ['history', 'autopilot'], plugins: [] });

      expect(await second).toEqual(new Set(['history', 'autopilot']));
    });
  });

  describe('requests', () => {
    it('sends to the v2 URL with the given method', async () => {
      endpoint$.next(connected());
      const promise = service.post('notifications/abc/silence');
      const req = httpMock.expectOne('http://boat:3000/signalk/v2/api/notifications/abc/silence');
      expect(req.request.method).toBe('POST');
      req.flush({ state: 'COMPLETED', statusCode: 200, message: 'OK' });

      expect((await promise).ok).toBe(true);
    });

    it('fails with no-endpoint without a request when not connected', async () => {
      const result = await service.get('history/paths');

      expect(!result.ok && result.error.reason).toBe('no-endpoint');
      httpMock.expectNone(() => true);
    });
  });

  describe('APIs present on the server', () => {
    const FEATURES_URL = 'http://boat:3000/signalk/v2/features';

    beforeEach(() => endpoint$.next(connected()));

    it('reads /signalk/v2/features', async () => {
      const promise = service.hasApi('notifications');
      httpMock.expectOne(FEATURES_URL).flush({ apis: ['history', 'notifications'], plugins: [] });

      expect(await promise).toBe(true);
      expect(await service.hasApi('autopilot')).toBe(false);
    });

    it('loads once per connection', async () => {
      const first = service.getApis();
      httpMock.expectOne(FEATURES_URL).flush({ apis: ['history'], plugins: [] });
      await first;
      await service.getApis();
      httpMock.expectNone(FEATURES_URL);

      endpoint$.next(connected());
      const afterReconnect = service.getApis();
      httpMock.expectOne(FEATURES_URL).flush({ apis: ['history', 'autopilot'], plugins: [] });

      expect(await afterReconnect).toEqual(new Set(['history', 'autopilot']));
    });

    it('is unknown (null) on a server without /features, and is not asked again', async () => {
      const promise = service.hasApi('history');
      httpMock.expectOne(FEATURES_URL).flush('Cannot GET', { status: 404, statusText: 'Not Found' });

      expect(await promise).toBeNull();
      await service.getApis();
      httpMock.expectNone(FEATURES_URL);
    });

    it('asks again after a failure other than 404', async () => {
      const promise = service.getApis();
      httpMock.expectOne(FEATURES_URL).flush(null, { status: 500, statusText: 'Server Error' });
      expect(await promise).toBeNull();

      const retry = service.getApis();
      httpMock.expectOne(FEATURES_URL).flush({ apis: ['history'], plugins: [] });
      expect(await retry).toEqual(new Set(['history']));
    });

    it('is unknown without a request when not connected', async () => {
      endpoint$.next(DISCONNECTED);
      expect(await service.hasApi('history')).toBeNull();
      httpMock.expectNone(() => true);
    });
  });
});

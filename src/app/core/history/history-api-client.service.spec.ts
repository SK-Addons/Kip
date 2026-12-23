import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, afterEach } from 'vitest';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { SignalKConnectionService, IEndpointStatus } from '../signalk/signalk-connection.service';
import { ConfigService } from '../config/config.service';
import { fakeConfigService } from '../../../test-helpers/config.test-helper';
import { HistoryApiClientService, historyPath, withHistorySource } from './history-api-client.service';

class SignalKConnectionServiceStub {
  public serverServiceEndpoint$ = new BehaviorSubject<IEndpointStatus>({
    operation: 0,
    message: 'Not connected',
    serverDescription: null,
    httpServiceUrl: null,
    WsServiceUrl: null
  });
  public serverVersion$ = new BehaviorSubject<string | null>('2.38.0');
}

describe('HistoryApiClientService', () => {
  let service: HistoryApiClientService;
  let httpMock: HttpTestingController;
  let connectionStub: SignalKConnectionServiceStub;
  const config = fakeConfigService({ historyProvider: 'kip' });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        HistoryApiClientService,
        { provide: SignalKConnectionService, useClass: SignalKConnectionServiceStub },
        { provide: ConfigService, useValue: config }
      ]
    });

    service = TestBed.inject(HistoryApiClientService);
    httpMock = TestBed.inject(HttpTestingController);
    connectionStub = TestBed.inject(SignalKConnectionService) as unknown as SignalKConnectionServiceStub;
  });

  afterEach(() => {
    httpMock.verify();
  });

  /** Answers the provider lookup each read starts with, then lets the read go out. */
  async function answerProviders(providers: Record<string, unknown> = { 'signalk-to-influxdb2': { isDefault: true } }): Promise<void> {
    await new Promise(resolve => setTimeout(resolve));
    httpMock.expectOne(request => request.url.endsWith('/history/_providers')).flush(providers);
    await new Promise(resolve => setTimeout(resolve));
  }

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should return null when history endpoint is unavailable', async () => {
    const response = await service.getValues({ paths: 'navigation.speedThroughWater:avg' });

    expect(response).toBeNull();
    httpMock.expectNone(() => true);
  });

  it('should call the v2 API beside the v1 URL from discovery, proxy path included', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'https://kip.example/sk/signalk/v1/api/',
      WsServiceUrl: 'wss://kip.example/sk/signalk/v1/stream'
    });

    const promise = service.getContexts();
    await answerProviders();
    const req = httpMock.expectOne('https://kip.example/sk/signalk/v2/api/history/contexts');
    req.flush(['vessels.self']);

    expect(await promise).toEqual(['vessels.self']);
  });

  describe('provider choice', () => {
    beforeEach(() => {
      connectionStub.serverServiceEndpoint$.next({
        operation: 2,
        message: 'Connected',
        serverDescription: 'Signal K',
        httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
        WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
      });
    });

    it('asks for the KIP provider when the KIP plugin is registered, whatever the default', async () => {
      const values = service.getValues({ paths: 'navigation.speedOverGround', duration: 'PT1H' });
      await answerProviders({ 'signalk-to-influxdb2': { isDefault: true }, kip: { isDefault: false } });
      const req = httpMock.expectOne(request => request.url.endsWith('/history/values'));
      expect(req.request.params.get('provider')).toBe('kip');
      req.flush({ context: 'vessels.self', range: { from: 'a', to: 'b' }, values: [], data: [] });
      await values;

      const paths = service.getPaths({ duration: 'PT1H' });
      await answerProviders({ kip: { isDefault: true } });
      const pathsReq = httpMock.expectOne(request => request.url.endsWith('/history/paths'));
      expect(pathsReq.request.params.get('provider')).toBe('kip');
      pathsReq.flush([]);
      await paths;
    });

    it('reads from the server default, without asking for the providers, when this display chose it', async () => {
      config.setSettings({ historyProvider: 'default' });
      try {
        const contexts = service.getContexts({ duration: 'PT1H' });
        await new Promise(resolve => setTimeout(resolve));
        httpMock.expectNone(request => request.url.endsWith('/history/_providers'));
        const req = httpMock.expectOne(request => request.url.endsWith('/history/contexts'));
        expect(req.request.params.has('provider')).toBe(false);
        req.flush(['vessels.self']);
        await contexts;
      } finally {
        config.setSettings({ historyProvider: 'kip' });
      }
    });

    it('leaves the provider out when the KIP plugin is not registered (server default)', async () => {
      const contexts = service.getContexts({ duration: 'PT1H' });
      await answerProviders({ 'signalk-to-influxdb2': { isDefault: true } });
      const req = httpMock.expectOne(request => request.url.endsWith('/history/contexts'));
      expect(req.request.params.has('provider')).toBe(false);
      req.flush(['vessels.self']);
      await contexts;
    });

    it('leaves the provider out when the provider list cannot be read', async () => {
      const values = service.getValues({ paths: 'navigation.speedOverGround', duration: 'PT1H' });
      await new Promise(resolve => setTimeout(resolve));
      httpMock.expectOne(request => request.url.endsWith('/history/_providers'))
        .flush(null, { status: 500, statusText: 'Server Error' });
      await new Promise(resolve => setTimeout(resolve));
      const req = httpMock.expectOne(request => request.url.endsWith('/history/values'));
      expect(req.request.params.has('provider')).toBe(false);
      req.flush({ context: 'vessels.self', range: { from: 'a', to: 'b' }, values: [], data: [] });
      await values;
    });

    it('shares one provider lookup between reads started together', async () => {
      const first = service.getPaths({ duration: 'PT1H' });
      const second = service.getContexts({ duration: 'PT1H' });
      await answerProviders({ kip: { isDefault: true } });
      httpMock.expectOne(request => request.url.endsWith('/history/paths')).flush([]);
      httpMock.expectOne(request => request.url.endsWith('/history/contexts')).flush([]);
      await Promise.all([first, second]);
    });

    it.each([
      ['2.29.0', 'navigation.speedOverGround:avg|can0.115'],
      ['2.28.1', 'navigation.speedOverGround:avg'],
      [null, 'navigation.speedOverGround:avg']
    ])('on server %s, sends the source only where the server reads it', async (version, expectedPaths) => {
      connectionStub.serverVersion$.next(version);
      const values = service.getValues({ paths: 'navigation.speedOverGround:avg|can0.115', duration: 'PT1H' });
      await answerProviders({});
      const req = httpMock.expectOne(request => request.url.endsWith('/history/values'));
      expect(req.request.params.get('paths')).toBe(expectedPaths);
      req.flush({ context: 'vessels.self', range: { from: 'a', to: 'b' }, values: [], data: [] });
      await values;
    });

    it('lists the registered providers', async () => {
      const providers = service.getProviders();
      httpMock.expectOne('http://localhost:3000/signalk/v2/api/history/_providers')
        .flush({ kip: { isDefault: true }, 'signalk-parquet': { isDefault: false } });
      expect(await providers).toEqual(['kip', 'signalk-parquet']);
    });
  });

  it('should return null when the server has no History provider (501)', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({ paths: 'navigation.speedOverGround', duration: 'PT1H' });
    await answerProviders({});
    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    req.flush({ error: 'No history api provider configured' }, { status: 501, statusText: 'Not Implemented' });

    expect(await promise).toBeNull();
  });

  it('should pass duration to history values endpoint', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({
      paths: 'navigation.speedThroughWater:average',
      duration: 'PT10M',
      resolution: 1
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('paths')).toBe('navigation.speedThroughWater:average');
    expect(req.request.params.get('duration')).toBe('PT10M');
    expect(req.request.params.get('resolution')).toBe('1');

    req.flush({
      context: 'vessels.self',
      range: { from: '2026-02-16T12:00:00.000Z', to: '2026-02-16T12:10:00.000Z' },
      values: [{ path: 'navigation.speedThroughWater', method: 'average' }],
      data: [['2026-02-16T12:00:00.000Z', 3.2]]
    });

    const response = await promise;
    expect(response).toBeTruthy();
    expect(response?.values[0].method).toBe('average');
  });

  it('should fetch values from v2 history endpoint with resolution in seconds', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({
      paths: 'navigation.speedThroughWater:avg',
      from: '2026-02-16T12:00:00.000Z',
      resolution: 1
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('paths')).toBe('navigation.speedThroughWater:avg');
    expect(req.request.params.get('from')).toBe('2026-02-16T12:00:00.000Z');
    expect(req.request.params.get('resolution')).toBe('1');

    req.flush({
      context: 'vessels.self',
      range: { from: '2026-02-16T12:00:00.000Z', to: '2026-02-16T12:01:00.000Z' },
      values: [{ path: 'navigation.speedThroughWater', method: 'avg' }],
      data: [['2026-02-16T12:00:00.000Z', 3.2]]
    });

    const response = await promise;
    expect(response).toBeTruthy();
    expect(response?.data.length).toBe(1);
  });

  it('should pass through string resolution without restriction', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({
      paths: 'environment.wind.speedApparent:avg',
      resolution: 'PT1S'
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    expect(req.request.params.get('resolution')).toBe('PT1S');

    req.flush({
      context: 'vessels.self',
      range: { from: '2026-02-16T12:00:00.000Z', to: '2026-02-16T12:01:00.000Z' },
      values: [{ path: 'environment.wind.speedApparent', method: 'avg' }],
      data: []
    });

    const response = await promise;
    expect(response).toBeTruthy();
  });

  it('should pass duration query to history paths endpoint', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getPaths({ duration: 'PT1H' });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/paths'
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('duration')).toBe('PT1H');

    req.flush(['navigation.speedThroughWater', 'environment.wind.speedTrue']);

    const response = await promise;
    expect(response).toEqual(['navigation.speedThroughWater', 'environment.wind.speedTrue']);
  });

  it('should pass from/to query to history contexts endpoint', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getContexts({
      from: '2026-02-16T12:00:00.000Z',
      to: '2026-02-16T12:01:00.000Z'
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/contexts'
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('from')).toBe('2026-02-16T12:00:00.000Z');
    expect(req.request.params.get('to')).toBe('2026-02-16T12:01:00.000Z');

    req.flush(['vessels.self', 'vessels.urn:mrn:signalk:uuid:example']);

    const response = await promise;
    expect(response).toEqual(['vessels.self', 'vessels.urn:mrn:signalk:uuid:example']);
  });

  it('should pass numeric zero resolution when provided', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({
      paths: 'navigation.courseOverGroundTrue:avg',
      resolution: 0
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    expect(req.request.params.get('resolution')).toBe('0');

    req.flush({
      context: 'vessels.self',
      range: { from: '2026-02-16T12:00:00.000Z', to: '2026-02-16T12:01:00.000Z' },
      values: [{ path: 'navigation.courseOverGroundTrue', method: 'avg' }],
      data: []
    });

    const response = await promise;
    expect(response).toBeTruthy();
  });

  it('should return null when history values endpoint returns 404 (plugin/API missing)', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({
      paths: 'navigation.speedThroughWater:avg',
      resolution: 1
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    expect(req.request.method).toBe('GET');
    req.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });

    const response = await promise;
    expect(response).toBeNull();
  });

  it('should return null when history paths endpoint returns 500', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getPaths({
      from: '2026-02-16T12:00:00.000Z',
      to: '2026-02-16T12:01:00.000Z'
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/paths'
    );
    expect(req.request.method).toBe('GET');
    req.flush({ message: 'Server Error' }, { status: 500, statusText: 'Server Error' });

    const response = await promise;
    expect(response).toBeNull();
  });

  it('should return null when history contexts endpoint returns 500', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getContexts({ duration: 'PT10M' });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/contexts'
    );
    expect(req.request.method).toBe('GET');
    req.flush({ message: 'Server Error' }, { status: 500, statusText: 'Server Error' });

    const response = await promise;
    expect(response).toBeNull();
  });

  it('should still preload history when endpoint is available', async () => {
    connectionStub.serverServiceEndpoint$.next({
      operation: 2,
      message: 'Connected',
      serverDescription: 'Signal K',
      httpServiceUrl: 'http://localhost:3000/signalk/v1/api/',
      WsServiceUrl: 'ws://localhost:3000/signalk/v1/stream'
    });

    const promise = service.getValues({
      paths: 'navigation.speedThroughWater:avg',
      resolution: 1
    });
    await answerProviders();

    const req = httpMock.expectOne((request) =>
      request.url === 'http://localhost:3000/signalk/v2/api/history/values'
    );
    expect(req.request.method).toBe('GET');

    req.flush({
      context: 'vessels.self',
      range: { from: '2026-02-16T12:00:00.000Z', to: '2026-02-16T12:01:00.000Z' },
      values: [{ path: 'navigation.speedThroughWater', method: 'avg' }],
      data: [['2026-02-16T12:00:00.000Z', 3.2]]
    });

    const response = await promise;
    expect(response).toBeTruthy();
  });
});

describe('historyPath', () => {
  it.each(['navigation.speedOverGround', 'self.navigation.speedOverGround', ' vessels.self.navigation.speedOverGround '])('gives the path without its prefix: %s', path => {
    expect(historyPath(path)).toBe('navigation.speedOverGround');
  });

  it('removes the prefix only where the path starts', () => {
    expect(historyPath('selfie.self.value')).toBe('selfie.self.value');
  });
});

describe('withHistorySource', () => {
  it('adds a specific source as |sourceRef, after the aggregate and its parameter', () => {
    expect(withHistorySource('navigation.speedOverGround:sma:5', 'n2k-on-ve.can0.115'))
      .toBe('navigation.speedOverGround:sma:5|n2k-on-ve.can0.115');
  });

  it('adds nothing for the default source or no source', () => {
    expect(withHistorySource('navigation.speedOverGround:avg', 'default')).toBe('navigation.speedOverGround:avg');
    expect(withHistorySource('navigation.speedOverGround:avg', '')).toBe('navigation.speedOverGround:avg');
    expect(withHistorySource('navigation.speedOverGround:avg', null)).toBe('navigation.speedOverGround:avg');
    expect(withHistorySource('navigation.speedOverGround:avg', undefined)).toBe('navigation.speedOverGround:avg');
  });
});

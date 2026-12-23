import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { AutopilotInfo } from '@signalk/server-api';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutopilotApiClientService, steeringModes } from './autopilot-api-client.service';
import { IEndpointStatus, SignalKConnectionService } from './signalk-connection.service';

const API = 'http://boat:3000/signalk/v2/api/vessels/self/autopilots';

/** Options as the real providers publish them. */
const RAYMARINE: AutopilotInfo = {
  options: {
    states: [
      { name: 'standby', engaged: false },
      { name: 'auto', engaged: true },
      { name: 'wind', engaged: true },
      { name: 'route', engaged: true }
    ],
    modes: [],
    actions: []
  },
  mode: null, state: 'standby', engaged: false, target: null
};
const PYPILOT: AutopilotInfo = {
  options: {
    states: [{ name: 'enabled', engaged: true }, { name: 'disabled', engaged: false }],
    modes: ['compass', 'gps', 'nav', 'wind', 'true wind'],
    actions: []
  },
  mode: 'compass', state: 'disabled', engaged: false, target: null
};

describe('AutopilotApiClientService', () => {
  let client: AutopilotApiClientService;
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
    client = TestBed.inject(AutopilotApiClientService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  /** Lets the next request of an async chain go out, then answers it. */
  async function answer(method: string, url: string, body: object = { state: 'COMPLETED', statusCode: 200 }) {
    await new Promise(resolve => setTimeout(resolve));
    const req = httpMock.expectOne(r => r.method === method && r.url === url);
    req.flush(body);
    return req.request;
  }

  it('sends each command to its Autopilot API route, on the server from discovery', async () => {
    const calls: [() => Promise<unknown>, string, string, unknown][] = [
      [() => client.engage('_default'), 'POST', `${API}/_default/engage`, null],
      [() => client.disengage('_default'), 'POST', `${API}/_default/disengage`, null],
      [() => client.adjustTarget('_default', -10), 'PUT', `${API}/_default/target/adjust`, { value: -10, units: 'deg' }],
      [() => client.setTarget('_default', 270), 'PUT', `${API}/_default/target`, { value: 270, units: 'deg' }],
      [() => client.tack('_default', 'port'), 'POST', `${API}/_default/tack/port`, null],
      [() => client.gybe('_default', 'starboard'), 'POST', `${API}/_default/gybe/starboard`, null],
      [() => client.startDodge('_default'), 'POST', `${API}/_default/dodge`, null],
      [() => client.adjustDodge('_default', 1), 'PUT', `${API}/_default/dodge`, { value: 1, units: 'deg' }],
      [() => client.stopDodge('_default'), 'DELETE', `${API}/_default/dodge`, null],
      [() => client.advanceWaypoint(), 'PUT', 'http://boat:3000/signalk/v2/api/vessels/self/navigation/course/activeRoute/nextPoint', { value: 1 }]
    ];
    for (const [call, method, url, body] of calls) {
      const result = call();
      const request = await answer(method, url);
      expect(request.body ?? null).toEqual(body);
      expect(await result).toMatchObject({ ok: true });
    }
  });

  it('keeps the provider message when a command fails', async () => {
    const result = client.gybe('_default', 'port');
    await new Promise(resolve => setTimeout(resolve));
    httpMock.expectOne(`${API}/_default/gybe/port`)
      .flush({ state: 'FAILED', statusCode: 500, message: 'Not implemented!' }, { status: 500, statusText: 'Server Error' });

    expect(await result).toMatchObject({ ok: false, error: { reason: 'server', message: 'Not implemented!' } });
  });

  it('fills option lists a provider leaves out', async () => {
    const info = client.getInfo('_default');
    await answer('GET', `${API}/_default`, { state: 'standby', engaged: false, options: { states: [] } });
    expect(await info).toMatchObject({ ok: true, data: { mode: null, options: { modes: [], states: [], actions: [] } } });
  });

  describe('selectMode', () => {
    it('sets the state for a provider whose states are its modes (Raymarine, B&G)', async () => {
      const result = client.selectMode('_default', 'wind');
      await answer('GET', `${API}/_default`, RAYMARINE);
      const request = await answer('PUT', `${API}/_default/state`);

      expect(request.body).toEqual({ value: 'wind' });
      expect((await result).ok).toBe(true);
    });

    it('sets the mode, then the engaged state, for a provider with modes (pypilot)', async () => {
      const result = client.selectMode('_default', 'wind');
      await answer('GET', `${API}/_default`, PYPILOT);
      expect((await answer('PUT', `${API}/_default/mode`)).body).toEqual({ value: 'wind' });
      await answer('GET', `${API}/_default`, { ...PYPILOT, mode: 'wind' });
      expect((await answer('PUT', `${API}/_default/state`)).body).toEqual({ value: 'enabled' });

      expect((await result).ok).toBe(true);
    });

    it('does not engage again when setting the mode engaged the pilot (Furuno, Garmin)', async () => {
      const result = client.selectMode('_default', 'compass');
      await answer('GET', `${API}/_default`, PYPILOT);
      await answer('PUT', `${API}/_default/mode`);
      await answer('GET', `${API}/_default`, { ...PYPILOT, mode: 'compass', engaged: true });

      expect((await result).ok).toBe(true);
    });

    it('refuses a mode the provider does not offer, without sending a command', async () => {
      const result = client.selectMode('_default', 'nav');
      await answer('GET', `${API}/_default`, RAYMARINE);

      expect(await result).toMatchObject({ ok: false, error: { reason: 'invalid' } });
    });
  });

  it('lists the steering modes: the modes, or the engaged states without modes', () => {
    expect(steeringModes(PYPILOT)).toEqual(['compass', 'gps', 'nav', 'wind', 'true wind']);
    expect(steeringModes(RAYMARINE)).toEqual(['auto', 'wind', 'route']);
  });
});

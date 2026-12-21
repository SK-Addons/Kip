import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ConnectionStateMachine } from './connection-state-machine.service';
import { IEndpointStatus, SignalKConnectionService } from './signalk-connection.service';

describe('SignalKConnectionService', () => {
  let service: SignalKConnectionService;
  let httpMock: HttpTestingController;
  const origin = window.location.origin;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ConnectionStateMachine,
          useValue: {
            setHTTPRetryCallback: vi.fn(),
            startHTTPDiscovery: vi.fn(),
            onHTTPDiscoverySuccess: vi.fn(),
            onHTTPDiscoveryError: vi.fn()
          }
        }
      ]
    });
    service = TestBed.inject(SignalKConnectionService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('uses the origin KIP was loaded from as the server URL', () => {
    expect(service.serverUrl).toBe(origin);
  });

  it('keeps the paths the server announces, on the page origin (reverse proxy or tunnel)', async () => {
    const connecting = service.initializeConnection(false);
    httpMock.expectOne(`${origin}/signalk/`).flush({
      endpoints: {
        v1: {
          version: '1.0.0',
          'signalk-http': 'http://192.168.1.10:3000/signalk/v1/api/',
          'signalk-ws': 'ws://192.168.1.10:3000/signalk/v1/stream'
        }
      },
      server: { id: 'signalk-server-node', version: '2.38.2' }
    });
    await connecting;

    const endpoint: IEndpointStatus = service.serverServiceEndpoint$.getValue();
    const wsOrigin = origin.replace(/^http/, 'ws');
    expect(endpoint.operation).toBe(2);
    expect(endpoint.httpServiceUrl).toBe(`${origin}/signalk/v1/api/`);
    expect(endpoint.WsServiceUrl).toBe(`${wsOrigin}/signalk/v1/stream`);
  });
});

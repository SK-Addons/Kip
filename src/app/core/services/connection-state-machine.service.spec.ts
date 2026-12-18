import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLifecycleService, IAppResume } from './app-lifecycle.service';
import { ConnectionState, ConnectionStateMachine } from './connection-state-machine.service';

describe('ConnectionStateMachine', () => {
  let service: ConnectionStateMachine;
  let resumed$: Subject<IAppResume>;

  /** The server was found and KIP finished starting. */
  const connectHttp = () => {
    service.startHTTPDiscovery();
    service.onHTTPDiscoverySuccess();
  };
  const resume = () => resumed$.next({ hiddenForMs: 60_000 });

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    resumed$ = new Subject<IAppResume>();
    TestBed.configureTestingModule({
      providers: [{ provide: AppLifecycleService, useValue: { resumed$ } }]
    });
    service = TestBed.inject(ConnectionStateMachine);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should calculate HTTP retry window from retry intervals', () => {
    const retryWindowMs = service.getHttpRetryWindowMs();

    expect(retryWindowMs).toBe(10000);
  });

  it('should add grace period to HTTP retry window', () => {
    const retryWindowMs = service.getHttpRetryWindowMs(2000);

    expect(retryWindowMs).toBe(12000);
  });

  it('adds the time each retry may take to the HTTP retry window', () => {
    expect(service.getHttpRetryWindowMs(2000, 10000)).toBe(42000);
  });

  describe('when KIP comes back', () => {
    it('leaves a WebSocket retry under way to its own timer', () => {
      service.enableWebSocketMode();
      connectHttp();
      service.onWebSocketError('closed while hidden');
      expect(service.currentState).toBe(ConnectionState.WebSocketRetrying);

      resume();

      expect(service.currentState).toBe(ConnectionState.WebSocketRetrying);
    });

    it('starts the WebSocket when the server is known but the WebSocket is not open', () => {
      connectHttp();
      service.enableWebSocketMode();
      expect(service.currentState).toBe(ConnectionState.HTTPConnected);

      resume();

      expect(service.currentState).toBe(ConnectionState.WebSocketConnecting);
    });

    it('leaves an open connection alone', () => {
      service.enableWebSocketMode();
      connectHttp();
      service.onWebSocketConnected();

      resume();

      expect(service.currentState).toBe(ConnectionState.Connected);
    });

    it('waits for KIP to finish starting', () => {
      connectHttp();

      resume();

      expect(service.currentState).toBe(ConnectionState.HTTPConnected);
    });

    it('does nothing while the server is not known', () => {
      service.enableWebSocketMode();

      resume();

      expect(service.currentState).toBe(ConnectionState.Disconnected);
    });
  });
});

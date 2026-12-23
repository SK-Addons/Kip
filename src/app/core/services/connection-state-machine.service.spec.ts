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

  describe('when the session ends', () => {
    const connect = () => {
      service.startHTTPDiscovery();
      service.onHTTPDiscoverySuccess();
      service.enableWebSocketMode();
      service.startWebSocketConnection();
      service.onWebSocketConnected();
    };

    it('stops the live data without a loss, and connects again for the next session', () => {
      connect();

      service.stopWebSocket();
      expect(service.currentState).toBe(ConnectionState.HTTPConnected);
      expect(service.dataStreamLost().lost).toBe(false);

      service.enableWebSocketMode();
      service.startWebSocketConnection();
      expect(service.currentState).toBe(ConnectionState.WebSocketConnecting);
    });

    it('drops a retry under way: nobody is there to connect', () => {
      vi.useFakeTimers();
      const retry = vi.fn();
      service.setWebSocketRetryCallback(retry);
      connect();
      service.onWebSocketError('cut off');

      service.stopWebSocket();
      vi.advanceTimersByTime(60_000);
      vi.useRealTimers();

      expect(retry).not.toHaveBeenCalled();
      expect(service.currentState).toBe(ConnectionState.HTTPConnected);
    });
  });

  describe('data stream loss guard', () => {
    const connect = () => {
      service.enableWebSocketMode();
      connectHttp();
      service.onWebSocketConnected();
    };

    it('is not lost before the stream ever ran', () => {
      service.enableWebSocketMode();
      service.startHTTPDiscovery();
      service.onHTTPDiscoveryError('unreachable');

      expect(service.dataStreamLost().lost).toBe(false);
    });

    it('is lost from the moment a live connection drops until it is connected again', () => {
      connect();

      service.onWebSocketError('connection lost');
      const loss = service.dataStreamLost();
      expect(loss.lost).toBe(true);
      expect(loss.since).toBeInstanceOf(Date);

      service.onWebSocketError('still down');
      expect(service.dataStreamLost()).toBe(loss);

      service.onWebSocketConnected();
      expect(service.dataStreamLost()).toEqual({ lost: false, since: null });
    });

    it('stays lost while the WebSocket is being started again after a loss', () => {
      connect();
      service.onWebSocketError('connection lost');

      service.startWebSocketConnection();

      expect(service.dataStreamLost().lost).toBe(true);
    });

    it('is not lost when the WebSocket is restarted on purpose', () => {
      connect();

      service.startWebSocketConnection();

      expect(service.dataStreamLost().lost).toBe(false);
    });
  });
});

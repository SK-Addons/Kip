import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed, inject } from '@angular/core/testing';
import type { PathValue, SourceRef, Timestamp } from '@signalk/server-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPathValueData } from '../interfaces/app-interfaces';
import { ISignalKDeltaMessage, ISkMetadata } from '../interfaces/signalk-interfaces';
import { SignalKDeltaService } from './signalk-delta.service';
import { ConnectionStateMachine } from './connection-state-machine.service';
import { SignalKConnectionService } from './signalk-connection.service';
import { AuthenticationService } from '../session/authentication.service';

describe('SignalkDeltaService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SignalKDeltaService]
    });
  });

  it('should be created', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
    expect(service).toBeTruthy();
  }));

  it('takes back its retry callback when it is destroyed: the state machine outlives it', () => {
    const machine = TestBed.inject(ConnectionStateMachine);
    const set = vi.spyOn(machine, 'setWebSocketRetryCallback');
    const clear = vi.spyOn(machine, 'clearWebSocketRetryCallback');
    const session = createEnvironmentInjector([SignalKDeltaService], TestBed.inject(EnvironmentInjector));
    session.get(SignalKDeltaService);

    session.destroy();

    expect(clear).toHaveBeenCalledExactlyOnceWith(set.mock.calls[0][0]);
  });

  describe('Signal K stale data detection', () => {
    const SELF = 'vessels.urn:mrn:signalk:uuid:self';
    const DECLARED_AT = '2026-03-28T10:01:15.000Z';
    const LAST_READING_AT = '2026-03-28T10:00:00.000Z';

    /** Feeds one websocket message to the service and returns the path values it emitted. */
    const receive = (service: SignalKDeltaService, message: ISignalKDeltaMessage): IPathValueData[] => {
      const emitted: IPathValueData[] = [];
      const sub = service.subscribeDataPathsUpdates().subscribe(value => emitted.push(value));
      (service as unknown as { processWebsocketMessage(msg: ISignalKDeltaMessage): void }).processWebsocketMessage(message);
      sub.unsubscribe();
      return emitted;
    };

    /** A value as it arrives in JSON: plain strings where server-api types brand them (Path, Timestamp). */
    interface IWireValue {
      path: string;
      value: unknown;
      state?: { timedOut?: boolean; lastValue?: { timestamp: string; value: unknown } };
    }

    const delta = (values: IWireValue[], timestamp = DECLARED_AT): ISignalKDeltaMessage =>
      ({ context: SELF, updates: [{ $source: 'n2k.1' as SourceRef, timestamp: timestamp as Timestamp, values: values as unknown as PathValue[] }] });

    it('gives a notification the time and the source of its update',
      inject([SignalKDeltaService], (service: SignalKDeltaService) => {
        const received: unknown[] = [];
        service.subscribeNotificationsUpdates().subscribe(notification => received.push(notification));

        receive(service, delta([{ path: 'notifications.mob', value: null }], LAST_READING_AT));

        expect(received).toEqual([{ context: SELF, source: 'n2k.1', path: 'notifications.mob', value: null, timestamp: LAST_READING_AT, replayed: false }]);
      }));

    it('names this vessel self, by its id, as vessels.self or without a context, in all it gives',
      inject([SignalKDeltaService], (service: SignalKDeltaService) => {
        const notifications: string[] = [], metadata: string[] = [];
        service.subscribeNotificationsUpdates().subscribe(({ context }) => notifications.push(context));
        service.subscribeMetadataUpdates().subscribe(({ context }) => metadata.push(context));
        const other = 'vessels.urn:mrn:imo:mmsi:123456789', contexts = [SELF, 'vessels.self', undefined, other];

        receive(service, { self: SELF } as ISignalKDeltaMessage);
        const values = contexts.flatMap(context => receive(service, { context, updates: [{
          ...delta([{ path: 'notifications.mob', value: null }, { path: 'navigation.speedOverGround', value: 3 }]).updates![0],
          meta: [{ path: 'navigation.speedOverGround', value: { description: '', units: 'm/s' } as ISkMetadata }]
        }] } as ISignalKDeltaMessage));

        const named = ['self', 'self', 'self', other];
        expect(values.map(({ context }) => context)).toEqual(named);
        expect(notifications).toEqual(named);
        expect(metadata).toEqual(named);
      }));

    it('leaves out the metadata of the notifications',
      inject([SignalKDeltaService], (service: SignalKDeltaService) => {
        const metadata: string[] = [];
        service.subscribeMetadataUpdates().subscribe(({ path }) => metadata.push(path));

        const meta = ['notifications.mob', 'navigation.speedOverGround'].map(path => ({ path, value: { description: '', units: 'm/s' } as ISkMetadata }));
        receive(service, { context: SELF, updates: [{ $source: 'n2k.1' as SourceRef, timestamp: DECLARED_AT as Timestamp, meta }] });

        expect(metadata).toEqual(['navigation.speedOverGround']);
      }));

    it('emits a timed-out value as null, stale since the update, with the last good reading timestamp',
      inject([SignalKDeltaService], (service: SignalKDeltaService) => {
        const emitted = receive(service, delta([{
          path: 'navigation.speedOverGround',
          value: null,
          state: { timedOut: true, lastValue: { timestamp: LAST_READING_AT, value: 5.5 } }
        }]));

        expect(emitted).toEqual([{
          context: SELF,
          path: 'navigation.speedOverGround',
          source: 'n2k.1',
          timestamp: LAST_READING_AT,
          value: null,
          staleSince: DECLARED_AT,
          lastValue: 5.5
        }]);
      }));

    it('times out each flattened leaf when the timed-out value was an object',
      inject([SignalKDeltaService], (service: SignalKDeltaService) => {
        const emitted = receive(service, delta([{
          path: 'navigation.position',
          value: null,
          state: { timedOut: true, lastValue: { timestamp: LAST_READING_AT, value: { latitude: 45.1, longitude: -73.2 } } }
        }]));

        expect(emitted.map(v => [v.path, v.value, v.staleSince, v.lastValue, v.objectRoot])).toEqual([
          ['navigation.position.latitude', null, DECLARED_AT, 45.1, 'navigation.position'],
          ['navigation.position.longitude', null, DECLARED_AT, -73.2, 'navigation.position'],
          ['navigation.position', null, DECLARED_AT, undefined, undefined],
        ]);
      }));

    it('keeps a null the source sent as a fresh value', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
      const emitted = receive(service, delta([{ path: 'environment.depth.belowTransducer', value: null }]));

      expect(emitted).toHaveLength(1);
      expect(emitted[0].value).toBeNull();
      expect(emitted[0].staleSince).toBeUndefined();
    }));

    it('tags values flattened out of an object with the object path', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
      const emitted = receive(service, delta([
        { path: 'navigation.position', value: { latitude: 45.1, longitude: -73.2 } },
        { path: 'navigation.speedOverGround', value: 5.5 }
      ]));

      expect(emitted.map(v => [v.path, v.objectRoot])).toEqual([
        ['navigation.position.latitude', 'navigation.position'],
        ['navigation.position.longitude', 'navigation.position'],
        ['navigation.speedOverGround', undefined],
      ]);
    }));
  });

  describe('socket close', () => {
    /** The socket internals the close handling works on: each socket gets a generation number. */
    interface ISocketInternals {
      _socketGeneration: number;
      socketWS$: { complete(): void } | null;
      handleSocketClosed(event: CloseEvent, generation: number): void;
    }
    const opened = (service: SignalKDeltaService, generation: number) =>
      (service as unknown as { handleSocketOpened(generation: number): void }).handleSocketOpened(generation);
    const close = (wasClean: boolean) => ({ wasClean, code: wasClean ? 1001 : 1006 }) as CloseEvent;

    const setup = (service: SignalKDeltaService) => {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const onError = vi.spyOn(TestBed.inject(ConnectionStateMachine), 'onWebSocketError').mockImplementation(() => undefined);
      const internals = service as unknown as ISocketInternals;
      internals._socketGeneration = 3;
      internals.socketWS$ = { complete: () => undefined };
      return { internals, onError };
    };

    it('reports a clean close from the server as a lost connection', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
      const { internals, onError } = setup(service);

      internals.handleSocketClosed(close(true), 3);

      expect(onError).toHaveBeenCalledOnce();
    }));

    it('does not report a close KIP asked for', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
      const { internals, onError } = setup(service);

      service.closeWS('test');
      internals.handleSocketClosed(close(true), 3);

      expect(onError).not.toHaveBeenCalled();
    }));

    it('ignores the opening of a socket KIP closed or replaced meanwhile', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
      setup(service);
      const onConnected = vi.spyOn(TestBed.inject(ConnectionStateMachine), 'onWebSocketConnected').mockImplementation(() => undefined);

      opened(service, 2);
      service.closeWS('test');
      opened(service, 3);

      expect(onConnected).not.toHaveBeenCalled();
    }));

    it('ignores a late close from a socket KIP already replaced', inject([SignalKDeltaService], (service: SignalKDeltaService) => {
      const { internals, onError } = setup(service);

      internals.handleSocketClosed(close(false), 2);

      expect(onError).not.toHaveBeenCalled();
    }));
  });

  describe('silent connection', () => {
    /** Stands for the browser's WebSocket: the test decides what the server sends. */
    class FakeWebSocket {
      static readonly sockets: FakeWebSocket[] = [];
      readyState = 0;
      readonly sent: unknown[] = [];
      onopen?: (event: Event) => void;
      onclose?: (event: CloseEvent) => void;
      onmessage?: (event: MessageEvent) => void;
      constructor() { FakeWebSocket.sockets.push(this); }
      send(data: string): void { this.sent.push(JSON.parse(data)); }
      close(): void { this.readyState = 2; }
      open(): void {
        this.readyState = 1;
        this.onopen?.(new Event('open'));
      }
      receive(message: object): void { this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent); }
    }
    const CHECK = { requestId: 'kip-connection-check', query: true };
    const sockets = FakeWebSocket.sockets;
    let service: SignalKDeltaService;
    let machine: ConnectionStateMachine;

    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal('WebSocket', FakeWebSocket);
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      sockets.length = 0;
      service = TestBed.inject(SignalKDeltaService);
      vi.spyOn(TestBed.inject(AuthenticationService), 'refreshLoginStatus').mockResolvedValue(undefined as never);
      machine = TestBed.inject(ConnectionStateMachine);
      TestBed.inject(SignalKConnectionService).serverServiceEndpoint$.next({
        operation: 2, message: '', serverDescription: null, httpServiceUrl: null, WsServiceUrl: 'ws://boat/signalk/v1/stream'
      });
      machine.enableWebSocketMode();
      machine.onHTTPDiscoverySuccess();
    });

    afterEach(() => {
      service.closeWS('test over');
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('sends nothing while messages arrive', () => {
      sockets[0].open();
      for (let second = 0; second < 30; second++) {
        vi.advanceTimersByTime(1000);
        sockets[0].receive({ updates: [] });
      }

      expect(sockets[0].sent).toEqual([]);
      expect(machine.isFullyConnected()).toBe(true);
    });

    it('stays connected to a quiet server that answers, and keeps the answer to itself', () => {
      const answers = vi.fn();
      service.subscribeRequestUpdates().subscribe(answers);
      sockets[0].open();
      for (let check = 1; check <= 3; check++) {
        vi.advanceTimersByTime(5000);
        expect(sockets[0].sent).toEqual(Array(check).fill(CHECK));
        sockets[0].receive({ requestId: CHECK.requestId, statusCode: 404 });
      }

      expect(machine.dataStreamLost().lost).toBe(false);
      expect(answers).not.toHaveBeenCalled();
      expect(sockets).toHaveLength(1);
    });

    it('tells the loss when the server does not answer, then connects again', () => {
      sockets[0].open();
      vi.advanceTimersByTime(9999);
      expect(machine.dataStreamLost().lost).toBe(false);

      vi.advanceTimersByTime(1);
      expect(machine.dataStreamLost().lost).toBe(true);
      expect(sockets[0].readyState).toBe(2);

      vi.advanceTimersByTime(3000);
      expect(sockets).toHaveLength(2);
      sockets[1].open();
      expect(machine.dataStreamLost().lost).toBe(false);
    });

    it('closes a socket that does not open, and tries again', () => {
      vi.advanceTimersByTime(13000);

      expect(sockets[0].readyState).toBe(2);
      expect(sockets).toHaveLength(2);
    });

    it('stops watching a socket KIP closed', () => {
      sockets[0].open();
      service.closeWS('test');
      vi.advanceTimersByTime(60000);

      expect(sockets[0].sent).toEqual([]);
      expect(sockets).toHaveLength(1);
    });
  });
});

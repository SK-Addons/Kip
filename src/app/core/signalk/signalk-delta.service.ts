import { DestroyRef, inject, OnDestroy, Service } from '@angular/core';
import type { PathValue, PathValueState } from '@signalk/server-api';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { webSocket, WebSocketSubject } from 'rxjs/webSocket';

import { ISignalKDeltaMessage, ISignalKMeta, ISignalKUpdateMessage } from '../interfaces/signalk-interfaces';
import { IMeta, IPathValueData } from "../interfaces/app-interfaces";
import { SignalKConnectionService, IEndpointStatus } from './signalk-connection.service'
import { AuthenticationService } from '../session/authentication.service';
import { ConnectionStateMachine, ConnectionState } from './connection-state-machine.service';
import { SignalKSubscriptionService } from './signalk-subscription.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';


/**
 * Operation value represent connection statuses.
 * @usageNotes `operation` field describes the type of operation being
 * performed on the connections.
 * `0 = Stopped
 * `1 = Connecting (connection being set up/under execution)
 * `2 = Connected
 * `3 = Error connecting
 * `4 = Resetting
 */
export interface IStreamStatus {
  operation: number;
  message: string;
}

/** What `emitValue` adds for a value Signal K timed out. */
interface ITimedOutEmit {
  staleSince: string;
  /** The source's last good reading timestamp. */
  timestamp: string;
  lastValue: unknown;
}

@Service({ autoProvided: false })
export class SignalKDeltaService implements OnDestroy {
  private readonly _destroyRef = inject(DestroyRef); // Inject DestroyRef

  // Signal K Requests message stream Observable
  private _skRequests$ = new Subject<ISignalKDeltaMessage>();
  // Signal K Notifications message stream Observable
  private _skNotificationsMsg$ = new Subject<PathValue>();
  // Signal K data path message stream Observable
  private _skValue$ = new Subject<IPathValueData>();
  // Signal K Metadata message stream Observer
  private _skMetadata$ = new Subject<IMeta>();
  // Self URN message stream Observer
  private _vesselSelfUrn$ = new Subject<string>();
  // local self URN to filter data based on root node (self or others)
  private _selfUrn?: string;

  // Delta Service Endpoint status publishing
  public streamEndpoint: IStreamStatus = {
    operation: 0,
    message: "Not connected",
  }
  public streamEndpoint$: BehaviorSubject<IStreamStatus> = new BehaviorSubject<IStreamStatus>(this.streamEndpoint);

  // Websocket config
  private endpointWS: string | null = null;
  private readonly WS_CONNECTION_SUBSCRIBE = "?subscribe=";
  private readonly WS_CONNECTION_META = "&sendMeta=all"; // default but we could use none + specific paths in the future
  private socketWS$: WebSocketSubject<object> | null = null;
  /** Generation of the current socket: each new socket gets the next number. */
  private _socketGeneration = 0;
  /** Generation of the last socket KIP closed itself (closeWS). */
  private _closedOnPurposeGeneration = 0;
  public socketWSCloseEvent$ = new Subject<CloseEvent>();
  public socketWSOpenEvent$ = new Subject<Event>();

  private server = inject(SignalKConnectionService);
  private auth = inject(AuthenticationService);
  private readonly subscription = inject(SignalKSubscriptionService);
  private connectionStateMachine = inject(ConnectionStateMachine);

  // Object flattening configuration - conservative settings for performance
  private readonly FLATTEN_CONFIG = {
    maxDepth: 3,        // Object recursive depth limit
    maxObjectSize: 20,  // Object number of property limit
    enableFlattening: true // Enable or disable recursive flattening of objects
  };
  private readonly DO_NOT_FLATTEN_PATHS = [  // StartWith paths fragment to exclude from flattening
    'displays.',
  ];

  private readonly retryCallback = (): void => {
    console.log('[Delta Service] Executing WebSocket retry via callback');
    this.retryWebSocketConnection();
  };

  constructor() {
    // Register WebSocket retry callback with ConnectionStateMachine
    this.connectionStateMachine.setWebSocketRetryCallback(this.retryCallback);

    // Monitor Connection Service Endpoint Status for WebSocket URL
    this.server.serverServiceEndpoint$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((endpointStatus: IEndpointStatus) => {
        if (endpointStatus.operation === 2) {
          this.endpointWS = endpointStatus.WsServiceUrl;
        }
      });

    // Monitor ConnectionStateMachine state changes
    this.connectionStateMachine.state$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((state: ConnectionState) => {
        switch (state) {
          case ConnectionState.WebSocketConnecting:
            this.handleWebSocketConnecting();
            break;
          case ConnectionState.Connected:
            // Connection handled by WebSocket open event
            break;
          case ConnectionState.Disconnected:
          case ConnectionState.WebSocketError:
            this.handleDisconnection();
            break;
        }
      });

    // WebSocket Open Event Handling
    this.socketWSOpenEvent$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe(() => {
        this.streamEndpoint.message = "Connected";
        this.streamEndpoint.operation = 2;
        console.log("[Delta Service] WebSocket connected");
        this.streamEndpoint$.next(this.streamEndpoint);

        // Notify ConnectionStateMachine of successful WebSocket connection
        this.connectionStateMachine.onWebSocketConnected();

        // A session that changed while the socket was down (expired, or another user signed in in this browser) shows
        // now. The first open follows the startup's own check.
        this.socketOpen = true;
        if (this.checkSessionOnOpen) void this.auth.refreshLoginStatus();
      });

  }

  /** The current socket opened, and has not been lost since. */
  private socketOpen = false;
  /** A connection was lost since startup: the next open checks the session again. */
  private checkSessionOnOpen = false;

  /**
   * Handles the close of the socket of a given generation. Only a close KIP asked for (closeWS)
   * is normal. Any other close of the current socket is a lost connection, even a clean one:
   * the server sends a clean close when it shuts down or restarts. A late close event from a
   * socket KIP already replaced is ignored.
   */
  private handleSocketClosed(event: CloseEvent, generation: number): void {
    this.socketWSCloseEvent$.next(event);
    if (generation !== this._socketGeneration) {
      return;
    }
    if (generation === this._closedOnPurposeGeneration) {
      console.log('[Delta Service] WebSocket closed');
      this.streamEndpoint.message = "WebSocket closed";
      this.streamEndpoint.operation = 0;
    } else {
      console.log(`[Delta Service] WebSocket ${event.wasClean ? 'closed by the server' : 'terminated due to socket error'}`);
      this.streamEndpoint.message = "WebSocket error";
      this.streamEndpoint.operation = 3;

      // Notify ConnectionStateMachine of WebSocket error
      this.connectionStateMachine.onWebSocketError('WebSocket connection lost');

      // The server may have dropped the socket because the session ended. Checked once per lost connection: a socket
      // that never opened (a retry during an outage) asks nothing.
      if (this.socketOpen) {
        this.socketOpen = false;
        this.checkSessionOnOpen = true;
        void this.auth.refreshLoginStatus();
      }
    }
    this.streamEndpoint$.next(this.streamEndpoint);
  }

  /**
   * Connect WebSocket to server. Called by ConnectionStateMachine.
   * No retry logic - that's handled by ConnectionStateMachine.
   */
  public connectWS(reason: string): void {
    this.streamEndpoint.message = "Connecting";
    this.streamEndpoint.operation = 1;
    console.log(`[Delta Service] ${reason}: WebSocket opening...`);
    this.streamEndpoint$.next(this.streamEndpoint);

    this.socketWS$ = this.getNewWebSocket();

    this.socketWS$.pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe({
        next: msgWS => this.processWebsocketMessage(msgWS),
        error: err => {
          console.error('[Delta Service] WebSocket error:', err);
          // Note: ConnectionStateMachine error reporting is handled in the close event handler
          // to avoid duplicate error reports for the same connection failure
        }
      });
  }

  /**
   * Retry WebSocket connection without changing ConnectionStateMachine state
   */
  private retryWebSocketConnection(): void {
    console.log('[Delta Service] Retrying WebSocket connection');
    if (!this.endpointWS) {
      console.warn('[Delta Service] No WebSocket endpoint available for retry');
      this.connectionStateMachine.onWebSocketError('No WebSocket endpoint available');
      return;
    }

    // Close existing connection if any
    if (this.socketWS$) {
      this.closeWS('Retrying connection');
    }

    // Start new WebSocket connection
    this.connectWS('WebSocket retry attempt');
  }

  private handleWebSocketConnecting(): void {
    if (!this.endpointWS) {
      console.warn('[Delta Service] No WebSocket endpoint available');
      this.connectionStateMachine.onWebSocketError('No WebSocket endpoint available');
      return;
    }

    // Close existing connection if any
    if (this.socketWS$) {
      this.closeWS('Starting new connection');
    }

    // Start new WebSocket connection
    this.connectWS('ConnectionStateMachine request');
  }

  /**
   * Handle disconnection states from ConnectionStateMachine
   */
  private handleDisconnection(): void {
    if (this.socketWS$) {
      this.closeWS('ConnectionStateMachine disconnection');
    }

    this.streamEndpoint.message = "Not connected";
    this.streamEndpoint.operation = 0;
    this.streamEndpoint$.next(this.streamEndpoint);
  }

  /**
   * Handles connection arguments, token and links socket Open/Close Observers
   */
  private getNewWebSocket(): WebSocketSubject<object> {
    // Asked at each opening, so a reconnection keeps the subscription in use.
    let args = this.WS_CONNECTION_SUBSCRIBE + this.subscription.subscription() + this.WS_CONNECTION_META;
    // The session cookie goes with the upgrade request; a device token only when no user is signed in.
    const deviceToken = this.auth.deviceTokenToSend();
    if (deviceToken) {
      args += "&token=" + deviceToken;
    }
    const generation = ++this._socketGeneration;
    return webSocket({
      url: this.endpointWS + args,
      closeObserver: { next: (event: CloseEvent) => this.handleSocketClosed(event, generation) },
      openObserver: this.socketWSOpenEvent$
    })
  }

  /**
  * Close Signal K server data stream WebSocket
  */
  public closeWS(reason: string) {
    if (this.socketWS$) {
      this._closedOnPurposeGeneration = this._socketGeneration;
      this.streamEndpoint.operation = 4; // closing status. Internal - no need to push to Observers
      console.log("[Delta Service] " + reason + ": WebSocket closing...");
      this.socketWS$.complete();
    }
  }

  /**
  * Send message to WebSocket stream recipient (SignalK server).
  * @param msg JSON formatted message to be sent. If the WebSocket is not
  * available, the message will be dropped. The socket parser will automatically
  * stringify the message.
  *
  * `*** Do not pre-stringify the msg param ***`
  */
  public publishDelta(msg: object): void {
    if (this.socketWS$) {
      this.socketWS$.next(msg);
    } else {
      console.log("[Delta Service] No WebSocket present to send message - dropping message");
    }
  }

  private processWebsocketMessage(message: ISignalKDeltaMessage) {
    if (message.updates) {
      this.parseUpdates(message.updates, message.context);
      return;
    }

    if (message.requestId) {
      this._skRequests$.next(message);
      return;
    }

    if (message.errorMessage) {
      console.warn("[Delta Service] Service received stream error message: " + message.errorMessage);
      return;
    }

    if (message.self) {
      this._selfUrn = message.self;
      this._vesselSelfUrn$.next(message.self);
      console.log(`[Delta Service] Server Name: ${message.name ?? ''}, Version: ${message.version ?? ''}, Roles: ${JSON.stringify(message.roles ?? [])}`);
      return;
    }

    console.warn("[Delta Service] Unknown message type. Message content:" + message);
  }

  private parseUpdates(updates: ISignalKUpdateMessage[], context?: string): void {
    // if (context != this._selfUrn) {    // remove non self root nodes
    //   return;
    // }

    updates.forEach(update => {
      if (update.meta !== undefined) {
        update.meta.forEach(meta => this.parseSkMeta(meta, context));
      }

      if (update.values !== undefined) {
        const resolvedContext = this.resolveContext(context);
        update.values.forEach(item => {
          if (item.path.startsWith("notifications.")) {  // It's a notification message, pass to notification service
            this._skNotificationsMsg$.next(item);
            return;
          }

          if (item.state?.timedOut === true) {
            this.emitTimedOut(resolvedContext, item.path, update, item.state);
            return;
          }

          if ((typeof(item.value) != 'object') || (item.value === null)) {
            // It's a Primitive type or a null value
            this.emitValue(resolvedContext, item.path, update, item.value);
            return;
          }

          // It's an object value: emit its leaves
          this.forEachLeaf(item.path, item.value, (leafPath, leafValue, objectRoot) =>
            this.emitValue(resolvedContext, leafPath, update, leafValue, objectRoot));
        });
      }
    });
  }

  /**
   * Splits an object value into the path values KIP stores, applying the flattening rules:
   * `DO_NOT_FLATTEN_PATHS` stay whole, objects within the limits are flattened recursively,
   * larger ones one level deep. `objectRoot` is passed for flattened leaves only.
   */
  private forEachLeaf(path: string, value: object, visit: (path: string, value: unknown, objectRoot?: string) => void): void {
    if (this.DO_NOT_FLATTEN_PATHS.some(sub_string => path.includes(sub_string))) {
      // Skip flattening, treat as a single value
      visit(path, value);
    } else if (this.FLATTEN_CONFIG.enableFlattening &&
      this.canFlattenCompletely(value, this.FLATTEN_CONFIG.maxDepth, this.FLATTEN_CONFIG.maxObjectSize)) {
      // Perform recursive flattening
      this.flattenObjectValue(value, path).forEach(flatItem => visit(flatItem.path, flatItem.value, path));
    } else {
      // Fall back to single-level flattening for objects that exceed limits
      Object.keys(value).forEach(key => visit(`${path}.${key}`, (value as Record<string, unknown>)[key], path));
    }
  }

  /**
   * Emits one path value. `objectRoot` is the path of the object it was flattened out of, if any.
   * `timedOut` is set for a value Signal K timed out. Optional fields are only added when set,
   * so a plain reading stays the smallest object.
   */
  private emitValue(context: string, path: string, update: ISignalKUpdateMessage, value: unknown, objectRoot?: string, timedOut?: ITimedOutEmit): void {
    const dataPath: IPathValueData = {
      context,
      path,
      source: update.$source,
      timestamp: timedOut?.timestamp ?? update.timestamp,
      value,
    };
    if (objectRoot !== undefined) {
      dataPath.objectRoot = objectRoot;
    }
    if (timedOut !== undefined) {
      dataPath.staleSince = timedOut.staleSince;
      dataPath.lastValue = timedOut.lastValue;
    }
    this._skValue$.next(dataPath);
  }

  /**
   * Emits a value Signal K timed out (Stale Data Detection) as `null` with `staleSince`, the
   * time the server declared it stale. The value keeps the timestamp of the source's last good
   * reading. When that reading was an object, each of its leaves times out, so the paths KIP
   * flattened out of it (e.g. `navigation.position.latitude`) go stale too. The object path then
   * times out as well, so leaves KIP holds that the last reading lacked go stale with them.
   */
  private emitTimedOut(context: string, path: string, update: ISignalKUpdateMessage, state: PathValueState): void {
    const staleSince = update.timestamp;
    const timestamp = state.lastValue?.timestamp ?? update.timestamp;
    const lastValue = state.lastValue?.value;

    if (typeof lastValue !== 'object' || lastValue === null) {
      this.emitValue(context, path, update, null, undefined, { staleSince, timestamp, lastValue });
      return;
    }

    let flattened = false;
    this.forEachLeaf(path, lastValue, (leafPath, leafLastValue, objectRoot) => {
      flattened ||= objectRoot !== undefined;
      this.emitValue(context, leafPath, update, null, objectRoot, { staleSince, timestamp, lastValue: leafLastValue });
    });
    if (flattened) {
      this.emitValue(context, path, update, null, undefined, { staleSince, timestamp, lastValue: undefined });
    }
  }

  /**
   * Validates if an object can be completely flattened within configured limits.
   * Uses all-or-nothing approach to prevent partial flattening.
   */
  private canFlattenCompletely(obj: unknown, maxDepth: number, maxSize: number, currentDepth = 0): boolean {
    if (currentDepth >= maxDepth) {
      return false;
    }

    if (typeof obj !== 'object' || obj === null) {
      return true;
    }

    const keys = Object.keys(obj);
    if (keys.length > maxSize) {
      return false;
    }

    // Check all nested objects recursively
    for (const key of keys) {
      if (!this.canFlattenCompletely((obj as Record<string, unknown>)[key], maxDepth, maxSize, currentDepth + 1)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Recursively flattens an object into an array of path-value pairs.
   * Only called after validation confirms complete flattening is possible.
   */
  private flattenObjectValue(obj: unknown, basePath: string, currentDepth = 0): {path: string, value: unknown}[] {
    const results: {path: string, value: unknown}[] = [];

    if (typeof obj !== 'object' || obj === null || currentDepth >= this.FLATTEN_CONFIG.maxDepth) {
      return [{ path: basePath, value: obj }];
    }

    const keys = Object.keys(obj);
    for (const key of keys) {
      const newPath = basePath ? `${basePath}.${key}` : key;
      const nestedResults = this.flattenObjectValue((obj as Record<string, unknown>)[key], newPath, currentDepth + 1);
      results.push(...nestedResults);
    }

    return results;
  }

  private parseSkMeta(metadata: ISignalKMeta, context?: string) {
    if (metadata.value.properties !== undefined) {
      const properties = metadata.value.properties as Record<string, unknown>;
      Object.keys(properties).forEach(key => {
        this._skMetadata$.next({
          context: this.resolveContext(context),
          path: `${metadata.path}.${key}`,
          meta: properties[key] as IMeta['meta'],
        });
      });
    } else {
      this._skMetadata$.next({
        context: this.resolveContext(context),
        path: metadata.path,
        meta: metadata.value,
      });
    }
  }

  private resolveContext(context?: string): string {
    return context ?? this._selfUrn ?? 'vessels.self';
  }

  // WebSocket Stream Status observable
  public getDataStreamStatusAsO() {
    return this.streamEndpoint$.asObservable();
  }

  public subscribeRequestUpdates(): Observable<ISignalKDeltaMessage> {
    return this._skRequests$.asObservable();
  }

  public subscribeNotificationsUpdates(): Observable<PathValue> {
    return this._skNotificationsMsg$.asObservable();
  }

  public subscribeDataPathsUpdates() : Observable<IPathValueData> {
    return this._skValue$.asObservable();
  }

  public subscribeMetadataUpdates() : Observable<IMeta> {
    return this._skMetadata$.asObservable();
  }

  public subscribeSelfUpdates(): Observable<string> {
    return this._vesselSelfUrn$.asObservable();
  }

  /**
  * Close the WebSocket on app termination. This send a Close to the server for
  * a clean disconnect. Else the server keeps buffering the messages that creates
  * an overflow.
  *
  * @memberof SignalKDeltaService
  */
  ngOnDestroy(): void {
    // The state machine outlives this service: a retry must not open a socket for it.
    this.connectionStateMachine.clearWebSocketRetryCallback(this.retryCallback);
    this.closeWS("App terminated");

    // Complete all the Observables
    this._skRequests$.complete();
    this._skNotificationsMsg$.complete();
    this._skValue$.complete();
    this._skMetadata$.complete();

    this._vesselSelfUrn$.complete();
    this.streamEndpoint$.complete();
    this.socketWSOpenEvent$.complete();
    this.socketWSCloseEvent$.complete();
    this.socketWS$?.complete();
  }
}

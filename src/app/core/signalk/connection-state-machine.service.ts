import { inject, Injectable, OnDestroy, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable } from 'rxjs';
import { AppLifecycleService } from '../platform/app-lifecycle.service';

/**
 * Connection state enumeration
 */
export enum ConnectionState {
  Disconnected = 'Disconnected',
  HTTPDiscovering = 'HTTPDiscovering',
  HTTPConnected = 'HTTPConnected',
  HTTPError = 'HTTPError',
  WebSocketConnecting = 'WebSocketConnecting',
  Connected = 'Connected',
  WebSocketRetrying = 'WebSocketRetrying'
}

/**
 * The state of the connection, with the text that tells it to the user.
 */
export interface IConnectionStatus {
  state: ConnectionState;
  message: string;
}

/**
 * Whether KIP lost its live data stream from Signal K. While `lost`, the values KIP
 * holds are the last ones received and may no longer be true.
 */
export interface IDataStreamLoss {
  /** True from the moment a live connection drops until the WebSocket is connected again. */
  lost: boolean;
  /** When the live connection dropped; `null` while the stream is live. */
  since: Date | null;
}

const DATA_STREAM_LIVE: IDataStreamLoss = Object.freeze({ lost: false, since: null });

/**
 * States that mean a live data stream dropped. Starting a WebSocket on purpose
 * (e.g. after a token change) is not a loss: KIP goes straight back to Connected.
 */
const DATA_STREAM_LOSS_STATES: ReadonlySet<ConnectionState> = new Set([
  ConnectionState.Disconnected,
  ConnectionState.HTTPDiscovering,
  ConnectionState.HTTPError,
  ConnectionState.WebSocketRetrying
]);

/** Time before a lost WebSocket is opened again. */
const WEB_SOCKET_RETRY_DELAY_MS = 3000;

@Injectable({
  providedIn: 'root'
})
export class ConnectionStateMachine implements OnDestroy {
  // State management
  private _currentState$ = new BehaviorSubject<ConnectionState>(ConnectionState.Disconnected);
  private _status$ = new BehaviorSubject<IConnectionStatus>({ state: ConnectionState.Disconnected, message: 'Not connected' });

  // Retry tracking
  private _webSocketRetryCount = 0;
  private _retryTimeout: NodeJS.Timeout | null = null;

  // Retry callback for WebSocket requests
  private _webSocketRetryCallback: (() => void) | null = null;

  // Mode tracking for APP_INITIALIZER compatibility
  private _isInitializationMode = true;

  /** Whether the WebSocket was ever connected: a stream that never ran cannot be lost. */
  private _hasConnected = false;
  private readonly _dataStreamLost = signal<IDataStreamLoss>(DATA_STREAM_LIVE);
  /**
   * Global guard for data freshness: set once when a live connection drops, cleared when the
   * WebSocket is connected again. Consumers read this one signal instead of marking each path.
   *
   * @example
   * const stale = computed(() => pathStale() || connection.dataStreamLost().lost);
   */
  public readonly dataStreamLost = this._dataStreamLost.asReadonly();

  constructor() {
    console.log('[ConnectionStateMachine] Service initialized');
    inject(AppLifecycleService).resumed$
      .pipe(takeUntilDestroyed())
      .subscribe(({ hiddenForMs }) => this.checkConnectionOnResume(hiddenForMs));
  }

  /**
   * Get current connection state as observable
   */
  public get state$(): Observable<ConnectionState> {
    return this._currentState$.asObservable();
  }

  /**
   * Get current connection status as observable (for notifications)
   */
  public get status$(): Observable<IConnectionStatus> {
    return this._status$.asObservable();
  }

  /**
   * Get current state value
   */
  public get currentState(): ConnectionState {
    return this._currentState$.getValue();
  }

  /**
   * Enable full functionality after APP_INITIALIZER completes
   */
  public enableWebSocketMode(): void {
    this._isInitializationMode = false;
    console.log('[ConnectionStateMachine] WebSocket mode enabled');
  }

  /**
   * Takes note that the live data connection was ended on purpose: its session is over, and `SignalKDeltaService`
   * closed the socket with it. No retry follows, nor a reconnection when KIP comes back to the screen, until the next
   * session calls `enableWebSocketMode()`. The server stays known; a discovery under way goes on.
   *
   * @example connectionStateMachine.stopWebSocket();
   */
  public stopWebSocket(): void {
    this._isInitializationMode = true;
    this._webSocketRetryCount = 0;
    if (!this.isHTTPConnected()) return;
    this.clearRetryTimer();
    this.setState(ConnectionState.HTTPConnected, 'Signal K server discovered');
  }

  /**
   * Set the WebSocket retry callback function
   */
  public setWebSocketRetryCallback(callback: () => void): void {
    this._webSocketRetryCallback = callback;
  }

  /**
   * Removes the WebSocket retry callback, when it is still the one given: the service that set it is going away,
   * and a retry must not open a socket for it.
   *
   * @param callback The callback that service set.
   * @example connectionStateMachine.clearWebSocketRetryCallback(this.retryCallback);
   */
  public clearWebSocketRetryCallback(callback: () => void): void {
    if (this._webSocketRetryCallback === callback) this._webSocketRetryCallback = null;
  }

  /**
   * Start HTTP discovery process
   */
  public startHTTPDiscovery(reason = 'Connection request'): void {
    console.log(`[ConnectionStateMachine] Starting HTTP discovery: ${reason}`);
    this.setState(ConnectionState.HTTPDiscovering, 'Discovering Signal K server...');
  }

  /**
   * HTTP discovery succeeded
   */
  public onHTTPDiscoverySuccess(): void {
    console.log('[ConnectionStateMachine] HTTP discovery successful');
    this.setState(ConnectionState.HTTPConnected, 'Signal K server discovered');

    // Only proceed to WebSocket if not in initialization mode
    if (!this._isInitializationMode) {
      this.startWebSocketConnection();
    }
  }

  /**
   * HTTP discovery failed. The startup, which asked for it, tries again.
   */
  public onHTTPDiscoveryError(error: string): void {
    console.log(`[ConnectionStateMachine] HTTP discovery failed: ${error}`);
    this.setState(ConnectionState.HTTPError, 'Cannot reach the Signal K server');
  }

  /**
   * Start WebSocket connection (only called after HTTP success and not in init mode)
   */
  public startWebSocketConnection(): void {
    if (!this.isHTTPConnected()) return;

    console.log('[ConnectionStateMachine] Starting WebSocket connection');
    this._webSocketRetryCount = 0;
    this.setState(ConnectionState.WebSocketConnecting, 'Connecting to Signal K Websocket...');
  }

  /**
   * WebSocket connection succeeded
   */
  public onWebSocketConnected(): void {
    console.log('[ConnectionStateMachine] WebSocket connected');
    this._webSocketRetryCount = 0;
    this.setState(ConnectionState.Connected, 'Connected to Signal K server');
  }

  /**
   * WebSocket connection failed
   */
  public onWebSocketError(error: string): void {
    console.log(`[ConnectionStateMachine] WebSocket error: ${error}`);

    // The server is being looked for already: the WebSocket opens once it is found.
    if (!this.isHTTPConnected()) return;

    this._webSocketRetryCount++;
    this.setState(ConnectionState.WebSocketRetrying, `WebSocket connection failed. Retry attempt ${this._webSocketRetryCount}...`);
    this.scheduleWebSocketRetry();
  }

  /**
   * Check if HTTP discovery is complete and successful
   */
  public isHTTPConnected(): boolean {
    return this.currentState === ConnectionState.HTTPConnected ||
           this.currentState === ConnectionState.WebSocketConnecting ||
           this.currentState === ConnectionState.Connected ||
           this.currentState === ConnectionState.WebSocketRetrying;
  }

  /**
   * Check if fully connected (WebSocket active)
   */
  public isFullyConnected(): boolean {
    return this.currentState === ConnectionState.Connected;
  }

  private setState(state: ConnectionState, message: string): void {
    // Update the guard first, so a state$ subscriber reading it sees it already in step.
    this.updateDataStreamLoss(state);
    this._currentState$.next(state);
    this._status$.next({ state, message });
  }

  private updateDataStreamLoss(state: ConnectionState): void {
    if (state === ConnectionState.Connected) {
      this._hasConnected = true;
      if (this._dataStreamLost().lost) {
        this._dataStreamLost.set(DATA_STREAM_LIVE);
      }
    } else if (this._hasConnected && !this._dataStreamLost().lost && DATA_STREAM_LOSS_STATES.has(state)) {
      this._dataStreamLost.set({ lost: true, since: new Date() });
    }
  }

  private scheduleWebSocketRetry(): void {
    this.clearRetryTimer();

    this._retryTimeout = setTimeout(() => {
      // The state does not change here: the result of the attempt gives the next one.
      console.log(`[ConnectionStateMachine] Executing WebSocket retry ${this._webSocketRetryCount}`);
      this._webSocketRetryCallback?.();
    }, WEB_SOCKET_RETRY_DELAY_MS);
  }

  /**
   * The browser may close the WebSocket while KIP is hidden (app switch, screen lock, device sleep). When KIP comes
   * back, reconnect it if the server is still known, unless a retry is already under way.
   */
  private checkConnectionOnResume(hiddenForMs: number): void {
    const reason = `App resumed after ${Math.round(hiddenForMs / 1000)} s`;
    if (this.isFullyConnected()) {
      console.log(`[ConnectionStateMachine] ${reason}: connection is active.`);
    } else if (this._isInitializationMode) {
      console.log(`[ConnectionStateMachine] ${reason}: still starting, nothing to do.`);
    } else if (this.isHTTPConnected() && this.currentState !== ConnectionState.WebSocketRetrying) {
      console.log(`[ConnectionStateMachine] ${reason}: WebSocket disconnected, reconnecting...`);
      this.startWebSocketConnection();
    } else {
      console.log(`[ConnectionStateMachine] ${reason}: HTTP not connected, cannot start WebSocket.`);
    }
  }

  private clearRetryTimer(): void {
    if (this._retryTimeout) {
      clearTimeout(this._retryTimeout);
      this._retryTimeout = null;
    }
  }

  /**
   * Ensure any scheduled retry is cancelled when the injector
   * disposes this service (e.g. app shutdown / HMR replacement) to avoid stray
   * callbacks retaining references.
   */
  ngOnDestroy(): void {
    this.clearRetryTimer();
    this._webSocketRetryCallback = null;
    this._currentState$?.complete();
    this._status$?.complete();
  }
}

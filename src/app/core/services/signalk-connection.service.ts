import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, catchError, lastValueFrom, throwError, timeout } from 'rxjs';
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { ConnectionStateMachine } from './connection-state-machine.service';
import type { DiscoveryData } from '@signalk/server-api/typebox';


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
export interface IEndpointStatus {
  operation: number;
  message: string;
  serverDescription: string | null;
  httpServiceUrl: string | null;     // v1 API endpoint
  WsServiceUrl: string | null;
  subscribeAll?: boolean;
}

/** Longest time (ms) a Signal K discovery request may take before it fails. */
export const HTTP_DISCOVERY_TIMEOUT_MS = 10000;

@Injectable({
  providedIn: 'root'
})
export class SignalKConnectionService {
  private readonly TIMEOUT_DURATION = HTTP_DISCOVERY_TIMEOUT_MS;
  private connectionStateMachine = inject(ConnectionStateMachine);

  constructor() {
    // Register HTTP retry callback with the ConnectionStateMachine
    this.connectionStateMachine.setHTTPRetryCallback(() => {
      console.log(`[SignalKConnectionService] Retrying connection to ${this.serverUrl}`);
      this.performHTTPDiscovery();
    });
  }

  public serverServiceEndpoint$: BehaviorSubject<IEndpointStatus> = new BehaviorSubject<IEndpointStatus>({
    operation: 0,
    message: "Not connected",
    serverDescription: null,
    httpServiceUrl: null,
    WsServiceUrl: null,
  });

  // Server information
  private serverName = '';
  public serverVersion$ = new BehaviorSubject<string | null>(null);
  private serverRoles: string[] = [];
  private http = inject(HttpClient);

  // Store current connection parameters for retries
  private currentSubscribeAll?: boolean;

  /**
   * Base URL of the Signal K server: the origin KIP was loaded from. KIP is always served by the
   * server it talks to, so a page opened through a reverse proxy or a tunnel (such as the Victron VRM
   * portal) reaches the server, and its session cookie, at that same address.
   *
   * @returns {string} The page origin, without a trailing slash, e.g. `https://boat.example.com`.
   *
   * @example
   * const pluginsUrl = `${connection.serverUrl}/plugins`;
   */
  public get serverUrl(): string {
    return window.location.origin;
  }

  /**
   * Connects to the Signal K server that serves KIP ({@link serverUrl}): retrieves the server's
   * endpoint information and starts the HTTP discovery process.
   *
   * @param {boolean} [subscribeAll] - Optional flag to subscribe to all Delta messages.
   * @return {Promise<void>} - A promise that resolves when the operation is complete.
   *
   * @example
   * await connection.initializeConnection(!config.unsubscribeRemoteSources);
   */
  public async initializeConnection(subscribeAll?: boolean): Promise<void> {
    // Kept for the retries
    this.currentSubscribeAll = subscribeAll;
    this.serverServiceEndpoint$.next({
      operation: 1,
      message: "Connecting...",
      serverDescription: null,
      httpServiceUrl: null,
      WsServiceUrl: null,
    });
    this.connectionStateMachine.startHTTPDiscovery(`Connecting to ${this.serverUrl}`);
    await this.performHTTPDiscovery();
  }

  /**
   * Runs the HTTP discovery and publishes its result, without changing the ConnectionStateMachine retry count.
   */
  private async performHTTPDiscovery(): Promise<void> {
    try {
      console.log("[Connection Service] Connecting to: " + this.serverUrl);
      const endpointResponse = await lastValueFrom(
        this.http.get<DiscoveryData>(`${this.serverUrl}/signalk/`, {observe: 'response'}).pipe(
          timeout(this.TIMEOUT_DURATION),
          catchError(err => {
            if (err.name === 'TimeoutError') {
              console.error('[Connection Service] Connection request timed out after ' + this.TIMEOUT_DURATION + 'ms');
            }
            return throwError(() => err);
          })
        )
      );

      const serverServiceEndpoints = this.processEndpointResponse(endpointResponse);
      this.connectionStateMachine.onHTTPDiscoverySuccess();
      this.serverServiceEndpoint$.next(serverServiceEndpoints);

    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.connectionStateMachine.onHTTPDiscoveryError(errorMessage);
      this.serverServiceEndpoint$.next({
        operation: 3,
        message: errorMessage,
        serverDescription: null,
        httpServiceUrl: null,
        WsServiceUrl: null,
        subscribeAll: !!this.currentSubscribeAll,
      });
      this.handleError(error);
    }
  }

  /**
   * Process Signal K endpoint response and configure HTTP/WebSocket URLs.
   * The server announces its own address, which behind a reverse proxy or a tunnel is an internal
   * one; only the paths are kept, on the page origin, so requests and the session cookie reach the
   * server the way the browser does.
   * @param endpointResponse - The HTTP response containing endpoint information
   * @returns Configured endpoint status object
   */
  private processEndpointResponse(endpointResponse: HttpResponse<DiscoveryData>): IEndpointStatus {
    if (!endpointResponse.body) {
      throw new Error('Signal K endpoint response body is empty');
    }

    const endpointBody = endpointResponse.body;
    console.debug("[Connection Service] Signal K HTTP Endpoints retrieved");
    this.serverVersion$.next(endpointBody.server.version);

    const httpUrl = endpointBody.endpoints.v1?.["signalk-http"];
    const wsUrl = endpointBody.endpoints.v1?.["signalk-ws"];

    const serverServiceEndpoints: IEndpointStatus = {
      operation: 2,
      message: endpointResponse.status?.toString() || "Connected",
      serverDescription: `${endpointBody.server.id} ${endpointBody.server.version}`,
      httpServiceUrl: httpUrl ? this.serverUrl + new URL(httpUrl).pathname : null,
      WsServiceUrl: wsUrl ? this.serverUrl.replace(/^http/, 'ws') + new URL(wsUrl).pathname : null,
      subscribeAll: !!this.currentSubscribeAll,
    };

    console.debug("[Connection Service] HTTP URI: " + serverServiceEndpoints.httpServiceUrl);
    console.debug("[Connection Service] WebSocket URI: " + serverServiceEndpoints.WsServiceUrl);
    return serverServiceEndpoints;
  }

  private handleError(error: unknown): never {
    const httpError = error instanceof HttpErrorResponse ? error : null;
    const errorMessage = httpError?.status === 0
      ? `[Connection Service] ${httpError?.name ?? 'Error'}: ${httpError?.message ?? String(error)}`
      : `[Connection Service] Backend returned code ${httpError?.status ?? 'unknown'}, body was: ${httpError?.error ?? String(error)}`;

    console.error(errorMessage);
    throw (httpError ?? new Error(errorMessage));
  }

  // Endpoint status and address observable
  public getServiceEndpointStatusAsO() {
    return this.serverServiceEndpoint$.asObservable();
  }

  public setServerInfo(name?: string, version?: string, roles?: string[]): void {
    this.serverName = name ?? this.serverName;
    this.serverRoles = roles ?? this.serverRoles;
    if (version) {
      this.serverVersion$.next(version);
    }
    console.log(`[Connection Service] Server Name: ${this.serverName}, Version: ${version ?? this.serverVersion$.getValue() ?? ''}, Roles: ${JSON.stringify(this.serverRoles)}`);
  }

  public get skServerName() : string {
    return this.serverName;
  }

  public get skServerVersion() : string {
    return this.serverVersion$.getValue() ?? '';
  }

  public get skServerRoles() : string[] {
    return this.serverRoles;
  }
}

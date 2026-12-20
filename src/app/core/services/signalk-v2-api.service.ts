import { HttpClient } from '@angular/common/http';
import { computed, inject, Service } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, scan } from 'rxjs';
import type { FeatureInfo, SignalKApiId } from '@signalk/server-api';
import type { ISkHttpRequestOptions, ISkHttpResult, TSkHttpMethod } from '../interfaces/signalk-http.interfaces';
import { SignalKConnectionService } from './signalk-connection.service';
import { joinUrl, skHttpRequest } from './signalk-http-request.util';

/**
 * Common base for calls to the Signal K v2 REST APIs (`/signalk/v2/api/...`).
 *
 * Each API client (History, Autopilot, Notifications) keeps its own parameters, response parsing and
 * its own rule for "provider active", because the server reports a missing provider differently per API.
 * This service gives them:
 * - the v2 base URL, beside the v1 URL from discovery (proxy mode included);
 * - one request path with normalized results and logging (`skHttpRequest`);
 * - the list of v2 APIs the server has (`GET /signalk/v2/features`), once per discovery.
 *
 * @example
 *   const result = await v2.get<string[]>('history/paths', { params: { duration: 'PT1H' } });
 *   if (!result.ok && result.error.reason === 'unavailable') { // no History provider on the server }
 */
@Service()
export class SignalKV2ApiService {
  private readonly http = inject(HttpClient);
  private readonly connection = inject(SignalKConnectionService);
  // Read values, not the status object: the connection service fills and re-sends the same object.
  private readonly v1Url = toSignal(
    this.connection.serverServiceEndpoint$.pipe(map(status => status.httpServiceUrl)),
    { requireSync: true }
  );
  /** Counts successful discoveries, so each connection gets its own `/features` load. */
  private readonly connectionCount = toSignal(
    this.connection.serverServiceEndpoint$.pipe(
      filter(status => status.operation === 2),
      scan(count => count + 1, 0)
    ),
    { initialValue: 0 }
  );

  /**
   * v2 API base URL with a trailing slash, or `null` when not connected.
   *
   * Signal K server discovery (`GET /signalk`) lists only v1 endpoints; the v2 API sits beside v1
   * on the same server (`/signalk/v1/api/` → `/signalk/v2/api/`).
   */
  public readonly baseUrl = computed(() => v2UrlBesideV1(this.v1Url()));

  private apisCache: { connection: number; apis: Promise<ReadonlySet<SignalKApiId> | null> } | null = null;

  /**
   * Builds the absolute URL of a v2 API path.
   *
   * @param path Path relative to `/signalk/v2/api/`, e.g. `'vessels/self/autopilots'`.
   * @returns The URL, or `null` when there is no v2 endpoint.
   */
  public url(path: string): string | null {
    const base = this.baseUrl();
    return base ? joinUrl(base, path) : null;
  }

  /** GET a v2 API path. See `skHttpRequest` for the result. */
  public get<T>(path: string, options?: ISkHttpRequestOptions<T>): Promise<ISkHttpResult<T>> {
    return this.request('GET', path, options);
  }

  /** POST to a v2 API path. See `skHttpRequest` for the result. */
  public post<T>(path: string, options?: ISkHttpRequestOptions<T>): Promise<ISkHttpResult<T>> {
    return this.request('POST', path, options);
  }

  /** PUT to a v2 API path. See `skHttpRequest` for the result. */
  public put<T>(path: string, options?: ISkHttpRequestOptions<T>): Promise<ISkHttpResult<T>> {
    return this.request('PUT', path, options);
  }

  /** DELETE a v2 API path. See `skHttpRequest` for the result. */
  public delete<T>(path: string, options?: ISkHttpRequestOptions<T>): Promise<ISkHttpResult<T>> {
    return this.request('DELETE', path, options);
  }

  /**
   * The v2 APIs the connected server has, from `GET /signalk/v2/features`.
   *
   * Loaded once per successful discovery (app start, reconnect after a failure, new server URL); a WebSocket
   * reconnect alone does not reload it. A failed load other than 404 is not kept, so the next call tries again.
   * This says whether an API exists, not whether it has a provider: each client checks that itself.
   *
   * @returns The API ids, or `null` when unknown (no v2 endpoint, or a server without `/features`).
   */
  public getApis(): Promise<ReadonlySet<SignalKApiId> | null> {
    const connection = this.connectionCount();
    if (this.apisCache?.connection !== connection) {
      this.apisCache = { connection, apis: this.loadApis(connection) };
    }
    return this.apisCache.apis;
  }

  /**
   * Whether the connected server has a v2 API.
   *
   * @param id The API id, e.g. `'notifications'`.
   * @returns `true` or `false`, or `null` when unknown: then try the call and read its result.
   * @example if (await v2.hasApi('notifications') === false) { useV1Put(); }
   */
  public async hasApi(id: SignalKApiId): Promise<boolean | null> {
    const apis = await this.getApis();
    return apis ? apis.has(id) : null;
  }

  private request<T>(method: TSkHttpMethod, path: string, options?: ISkHttpRequestOptions<T>): Promise<ISkHttpResult<T>> {
    return skHttpRequest<T>(this.http, method, this.url(path), options);
  }

  private async loadApis(connection: number): Promise<ReadonlySet<SignalKApiId> | null> {
    const base = this.baseUrl();
    // The features route sits beside the API root: /signalk/v2/api/ → /signalk/v2/features
    const featuresUrl = base ? new URL('../features', base).href : null;
    const result = await skHttpRequest<FeatureInfo>(this.http, 'GET', featuresUrl, { validate: isFeatureInfo });
    if (result.ok) {
      return new Set(result.data.apis);
    }
    if (result.error.reason !== 'not-found' && this.apisCache?.connection === connection) {
      this.apisCache = null;
    }
    return null;
  }
}

const V1_API_PATH = /\/v1\/api\/?$/;

/**
 * `http://boat:3000/signalk/v1/api/` → `http://boat:3000/signalk/v2/api/` (a relative URL resolves against the page).
 * `null` for a URL that does not end in `/v1/api/`: Signal K server always serves v1 there, so the v2 path is unknown.
 */
function v2UrlBesideV1(v1Url: string | null): string | null {
  if (!v1Url) {
    return null;
  }
  try {
    const url = new URL(v1Url, window.location.href);
    if (!V1_API_PATH.test(url.pathname)) {
      return null;
    }
    url.pathname = url.pathname.replace(V1_API_PATH, '/v2/api/');
    return url.href;
  } catch {
    return null;
  }
}

function isFeatureInfo(body: unknown): body is FeatureInfo {
  return !!body && typeof body === 'object' && Array.isArray((body as { apis?: unknown }).apis);
}

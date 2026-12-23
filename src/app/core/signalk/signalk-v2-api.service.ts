import { HttpClient } from '@angular/common/http';
import { computed, inject, Service } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import type { ISkHttpRequestOptions, ISkHttpResult, TSkHttpMethod } from '../interfaces/signalk-http.interfaces';
import { SignalKConnectionService } from './signalk-connection.service';
import { joinUrl, skHttpRequest, urlBesideV1Api } from './signalk-http-request.util';

/**
 * Common base for calls to the Signal K v2 REST APIs (`/signalk/v2/api/...`).
 *
 * Each API client (History, Autopilot, Notifications) keeps its own parameters, response parsing and
 * its own rule for "provider active", because the server reports a missing provider differently per API.
 * This service gives them:
 * - the v2 base URL, beside the v1 URL from discovery;
 * - one request path with normalized results and logging (`skHttpRequest`).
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
  /**
   * v2 API base URL with a trailing slash, or `null` when not connected.
   *
   * Signal K server discovery (`GET /signalk`) lists only v1 endpoints; the v2 API sits beside v1
   * on the same server (`/signalk/v1/api/` → `/signalk/v2/api/`).
   */
  public readonly baseUrl = computed(() => urlBesideV1Api(this.v1Url(), '/v2/api/'));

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

  private request<T>(method: TSkHttpMethod, path: string, options?: ISkHttpRequestOptions<T>): Promise<ISkHttpResult<T>> {
    return skHttpRequest<T>(this.http, method, this.url(path), options);
  }
}

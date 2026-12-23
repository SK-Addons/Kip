import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type {
  ISkHttpError,
  ISkHttpRequestOptions,
  ISkHttpResult,
  TSkHttpErrorReason,
  TSkHttpMethod,
} from '../interfaces/signalk-http.interfaces';

const LOG_PREFIX = '[SignalK HTTP]';

/**
 * Joins a base URL and a relative path with exactly one slash between them.
 *
 * @param base Base URL, with or without a trailing slash.
 * @param path Path relative to the base, with or without a leading slash.
 * @returns The joined URL.
 * @example joinUrl('http://boat:3000/signalk/v2/api/', '/history/values') // 'http://boat:3000/signalk/v2/api/history/values'
 */
export function joinUrl(base: string, path: string): string {
  const trimmedBase = base.replace(/\/+$/, '');
  const trimmedPath = path.replace(/^\/+/, '');
  return trimmedPath ? `${trimmedBase}/${trimmedPath}` : `${trimmedBase}/`;
}

const V1_API_PATH = /\/v1\/api\/?$/;

/**
 * A Signal K URL beside the v1 API URL that discovery gives (a relative URL resolves against the page).
 * Discovery lists only the v1 API; the server serves the v2 API and applicationData beside it.
 *
 * @param v1Url The v1 API URL, such as `http://boat:3000/signalk/v1/api/`.
 * @param replacement What takes the place of `/v1/api/`, such as `/v2/api/` or `/v1/applicationData/`.
 * @returns The URL, or `null` for a URL that does not end in `/v1/api/`.
 * @example urlBesideV1Api('http://boat:3000/signalk/v1/api/', '/v2/api/') // 'http://boat:3000/signalk/v2/api/'
 */
export function urlBesideV1Api(v1Url: string | null, replacement: string): string | null {
  if (!v1Url) return null;
  try {
    const url = new URL(v1Url, window.location.href);
    if (!V1_API_PATH.test(url.pathname)) return null;
    url.pathname = url.pathname.replace(V1_API_PATH, replacement);
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Maps any error raised by an `HttpClient` call to a Signal K HTTP error.
 *
 * The message is the server's own when the body carries one: Signal K v2 APIs and the KIP plugin
 * send `{ state, statusCode, message }`, the History API sends `{ error }`.
 *
 * @param error The error thrown by the HTTP call.
 * @returns The normalized error.
 * @example toSkHttpError(new HttpErrorResponse({ status: 501, error: { error: 'No history api provider configured' } }))
 *   // { reason: 'unavailable', statusCode: 501, message: 'No history api provider configured' }
 */
export function toSkHttpError(error: unknown): ISkHttpError {
  if (!(error instanceof HttpErrorResponse)) {
    return { reason: 'network', message: error instanceof Error ? error.message : String(error) };
  }
  if (error.status === 0) {
    return { reason: 'network', statusCode: 0, message: error.message };
  }
  return {
    reason: reasonForStatus(error.status),
    statusCode: error.status,
    message: serverMessage(error.error) ?? error.message,
  };
}

/**
 * Sends one Signal K REST request and returns its outcome. Never throws.
 *
 * Authentication is added by `AuthenticationInterceptor`. Every call is logged the same way:
 * `console.debug` on success, `console.warn` on failure. A 404 is an answer like another when `options.absent` is set.
 *
 * @param http The `HttpClient` to send with.
 * @param method HTTP method.
 * @param url Absolute URL, or `null` when there is no endpoint (gives `no-endpoint` without a request).
 * @param options Body, query parameters and an optional response guard.
 * @returns The response body, or a normalized error.
 * @example
 *   const result = await skHttpRequest<string[]>(http, 'GET', url, { params: { duration: 'PT1H' } });
 *   if (result.ok) { use(result.data); } else if (result.error.reason === 'unavailable') { fallBack(); }
 */
export async function skHttpRequest<T>(
  http: HttpClient,
  method: TSkHttpMethod,
  url: string | null,
  options: ISkHttpRequestOptions<T> = {}
): Promise<ISkHttpResult<T>> {
  if (!url) {
    return fail(method, '(no endpoint)', { reason: 'no-endpoint', message: 'No endpoint available' });
  }

  try {
    const response = await firstValueFrom(
      http.request<T>(method, url, {
        body: options.body,
        params: options.params,
        timeout: options.timeout,
        ...(options.as !== undefined && { credentials: 'omit' as const, headers: options.as ? { authorization: `JWT ${options.as}` } : {} }),
        observe: 'response'
      })
    );
    const body: unknown = response.body;
    if (options.validate && !options.validate(body)) {
      return fail(method, url, { reason: 'bad-response', statusCode: response.status, message: 'Unexpected response body' });
    }
    console.debug(`${LOG_PREFIX} ${method} ${url} → ${response.status}`);
    return { ok: true, statusCode: response.status, data: body as T };
  } catch (error) {
    const failure = toSkHttpError(error);
    if (options.absent && failure.reason === 'not-found') {
      console.debug(`${LOG_PREFIX} ${method} ${url} → 404: ${options.absent}`);
      return { ok: false, error: failure };
    }
    return fail(method, url, failure);
  }
}

function reasonForStatus(status: number): TSkHttpErrorReason {
  switch (status) {
    case 400: return 'invalid';
    case 401: return 'unauthorized';
    case 403: return 'forbidden';
    case 404: return 'not-found';
    case 501:
    case 503: return 'unavailable';
    default: return status >= 200 && status < 300 ? 'bad-response' : 'server';
  }
}

function serverMessage(body: unknown): string | null {
  if (typeof body === 'string') {
    const text = body.trim();
    // An HTML error page (Express "Cannot GET ...") is not a readable message; inline tags are dropped.
    return text && !text.startsWith('<') ? text.replace(/<[^>]*>/g, '').trim() : null;
  }
  if (body && typeof body === 'object') {
    const { message, error } = body as { message?: unknown; error?: unknown };
    if (typeof message === 'string' && message) return message;
    if (typeof error === 'string' && error) return error;
  }
  return null;
}

function fail(method: TSkHttpMethod, url: string, error: ISkHttpError): ISkHttpResult<never> {
  console.warn(`${LOG_PREFIX} ${method} ${url} failed: ${error.reason}${error.statusCode ? ` (${error.statusCode})` : ''} ${error.message}`);
  return { ok: false, error };
}

import type { HttpParams } from '@angular/common/http';

/** HTTP methods used by Signal K REST calls. */
export type TSkHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/**
 * Why a Signal K HTTP call failed, independent of the API called.
 *
 * - `no-endpoint`: no URL to call (not connected, or the server does not publish this API version). No request was sent.
 * - `network`: no HTTP answer (server unreachable, CORS, timeout).
 * - `invalid`: 400, the server refused the request data.
 * - `unauthorized`: 401, login required or token expired.
 * - `forbidden`: 403, the user may not do this (Signal K ACL).
 * - `not-found`: 404, unknown resource, or an API the server does not have.
 * - `unavailable`: 501 or 503, the API exists but cannot serve (no provider, feature disabled).
 * - `server`: any other error status.
 * - `bad-response`: the answer could not be read, or failed the caller's `validate` guard.
 * - `cancelled`: dropped by the caller before it was sent. No request was sent.
 */
export type TSkHttpErrorReason =
  | 'no-endpoint'
  | 'network'
  | 'invalid'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'unavailable'
  | 'server'
  | 'bad-response'
  | 'cancelled';

export interface ISkHttpError {
  reason: TSkHttpErrorReason;
  /** HTTP status, when the server answered. */
  statusCode?: number;
  /** Server message when it sent one, otherwise a generic description. */
  message: string;
}

export interface ISkHttpSuccess<T> {
  ok: true;
  statusCode: number;
  data: T;
}

export interface ISkHttpFailure {
  ok: false;
  error: ISkHttpError;
}

/** Outcome of a Signal K HTTP call: the data, or a normalized error. Never throws. */
export type ISkHttpResult<T> = ISkHttpSuccess<T> | ISkHttpFailure;

/** Query parameters accepted by Signal K HTTP calls. */
export type TSkHttpParams = HttpParams | Record<string, string | number | boolean | readonly (string | number | boolean)[]>;

export interface ISkHttpRequestOptions<T> {
  /** Request body (POST, PUT). */
  body?: unknown;
  params?: TSkHttpParams;
  /** Longest wait for the answer, in ms: the request is then aborted and gives a `network` failure. */
  timeout?: number;
  /** Optional type guard run on the response body; a refused body gives a `bad-response` failure. */
  validate?: (body: unknown) => body is T;
  /**
   * Sends the request as someone else than this browser's session: with this token, or as nobody (null). The session
   * cookie is neither sent nor replaced by the answer.
   */
  as?: string | null;
  /** For a read whose data may not exist: what a 404 then means. It is logged as an answer, not as a failure. */
  absent?: string;
}

import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, effect, inject, Injector, Service } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import type { ISkHttpFailure, ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { joinUrl, skHttpRequest, urlBesideV1Api } from '../signalk/signalk-http-request.util';

/** KIP's application id in applicationData. */
const APP_ID = 'kip';

/**
 * An address of the applicationData API, for KIP's application id.
 *
 * @param v1Url The v1 API URL that discovery gives.
 * @param scope Where the file is.
 * @param version The file's version.
 * @param path The part to reach; the whole file when left out.
 * @returns The address, or null before the server is discovered.
 * @example applicationDataUrl(v1Url, 'user', 13, 'default')
 */
export function applicationDataUrl(v1Url: string | null, scope: TApplicationDataScope, version: number | string, path = ''): string | null {
  const base = urlBesideV1Api(v1Url, '/v1/applicationData/');
  return base ? joinUrl(base, [scope, APP_ID, String(version), path].filter(Boolean).join('/')) : null;
}

/**
 * Reads applicationData with a token of its own, outside the session: neither the session's cookie nor its identity
 * is sent or changed. For a look at a user's configuration before signing them in (`SignInCheckService`).
 *
 * @param http The HTTP client.
 * @param v1Url The v1 API URL that discovery gives.
 * @param token The token to read with.
 * @param longestWait Longest wait for each answer, in ms: a shorter wait asked for is kept.
 * @param absent What a missing file or member is called in the messages.
 * @returns The reads.
 * @example const found = await loadFromServer(readersOf(tokenReader(http, v1Url, token, 10_000, 'nothing there')));
 */
export function tokenReader(http: HttpClient, v1Url: string | null, token: string, longestWait: number, absent: string): Pick<ApplicationDataApiClientService, 'read' | 'listKeys'> {
  const wait = (timeout?: number): number => Math.min(timeout ?? longestWait, longestWait);
  return {
    read: <T>(scope: TApplicationDataScope, version: number | string, path = '', timeout?: number) =>
      skHttpRequest<T>(http, 'GET', applicationDataUrl(v1Url, scope, version, path), { as: token, timeout: wait(timeout), absent }),
    listKeys: (scope: TApplicationDataScope, version: number | string, path = '', timeout?: number) =>
      skHttpRequest<string[]>(http, 'GET', applicationDataUrl(v1Url, scope, version, path), { as: token, timeout: wait(timeout), absent, params: { keys: true } })
  };
}

/** Longest wait for a write's answer: a request the server never answers must not hold the writes behind it. */
const WRITE_TIMEOUT_MS = 30_000;
const CANCELLED: ISkHttpFailure = { ok: false, error: { reason: 'cancelled', message: 'Dropped: the session is over' } };

/** `user`: the signed-in user's or device's own folder. `global`: shared, written by admins only. */
export type TApplicationDataScope = 'user' | 'global';

/** One JSON Patch operation (RFC 6902). */
export interface IJsonPatchOperation {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
  path: string;
  value?: unknown;
  from?: string;
}

/**
 * Client of the Signal K applicationData API (v1 only: Signal K has no v2 applicationData API), for KIP's
 * application id. It knows nothing of KIP's configuration: the caller says which scope, file version and
 * path to read or write.
 *
 * Every write goes through one queue and leaves only when the previous one has finished, so writes reach the
 * server in the order they were made. A write without an answer after 30 s is aborted, and the next one leaves.
 * It belongs to the session it was created for: once the identity changes, or the client is destroyed, nothing more
 * is read or written, the writes still waiting included. They belonged to the previous user or device.
 * Results never throw: see `ISkHttpResult`.
 *
 * @example
 *   const result = await client.patch('user', 13, [{ op: 'add', path: '/default/app/autoNightMode', value: true }]);
 *   if (!result.ok && result.error.reason === 'unauthorized') { tellReadOnly(); }
 */
@Service({ autoProvided: false })
export class ApplicationDataApiClientService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthenticationService);
  private readonly injector = inject(Injector);
  private readonly discovery = toSignal(inject(SignalKConnectionService).serverServiceEndpoint$.pipe(
    map(status => ({ discovered: status.operation === 2, v1Url: status.httpServiceUrl }))
  ), { requireSync: true });

  /** The applicationData URL, with a trailing slash, or `null` before the server is discovered. */
  public readonly baseUrl = computed(() => urlBesideV1Api(this.discovery().v1Url, '/v1/applicationData/'));
  /** The server is discovered and a user or device is signed in: the `user` scope can be read and written. */
  public readonly ready = computed(() => this.discovery().discovered && this.auth.isSignedIn() && !!this.baseUrl());

  private queue: Promise<unknown> = Promise.resolve();
  private destroyed = false;
  /** Whom the session is for: the client is created with it. */
  private readonly identity = this.auth.identity();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed = true);
  }

  /**
   * Waits until the `user` scope can be used (`ready`).
   *
   * @param timeoutMs Longest wait.
   * @returns True when ready, false after the timeout.
   * @example if (!await client.waitUntilReady()) { showStartupProblem(); }
   */
  public waitUntilReady(timeoutMs = 10000): Promise<boolean> {
    if (this.ready()) return Promise.resolve(true);
    return new Promise<boolean>(resolve => {
      const watcher = effect(() => {
        if (!this.ready()) return;
        clearTimeout(timer);
        watcher.destroy();
        resolve(true);
      }, { injector: this.injector, manualCleanup: true });
      const timer = setTimeout(() => {
        watcher.destroy();
        resolve(false);
      }, timeoutMs);
    });
  }

  /**
   * Reads a file, or a part of it.
   *
   * @param scope Where the file is.
   * @param version The file's version (`13` reads `13.0.0.json`).
   * @param path The part to read, such as `default` or `default/app`; the whole file when left out.
   * @param timeout Longest wait for the answer, in ms; none when left out.
   * @returns The data.
   * @example const config = await client.read<IConfig>('user', 13, 'default');
   */
  public read<T>(scope: TApplicationDataScope, version: number | string, path = '', timeout?: number): Promise<ISkHttpResult<T>> {
    if (this.over()) return Promise.resolve(CANCELLED);
    return skHttpRequest<T>(this.http, 'GET', this.url(scope, version, path), {
      timeout,
      // Normal: a first start, a read-only account, no template. The address does not say whose folder `user` is.
      absent: scope === 'user' ? `nothing there for ${this.auth.identity()}` : 'nothing there'
    });
  }

  /**
   * Lists the keys of a file, or of a part of it.
   *
   * @param scope Where the file is.
   * @param version The file's version.
   * @param path The part whose keys to list; the file's top level when left out.
   * @param timeout Longest wait for the answer, in ms; none when left out.
   * @returns The keys, such as the ids of the profiles a file holds.
   * @example const ids = await client.listKeys('user', 13, 'profiles');
   */
  public listKeys(scope: TApplicationDataScope, version: number | string, path = '', timeout?: number): Promise<ISkHttpResult<string[]>> {
    if (this.over()) return Promise.resolve(CANCELLED);
    return skHttpRequest<string[]>(this.http, 'GET', this.url(scope, version, path), { params: { keys: true }, timeout, absent: 'nothing there' });
  }

  /**
   * Replaces a part of a file with a value, through the write queue.
   *
   * @param scope Where the file is.
   * @param version The file's version.
   * @param path The part to replace, such as `default`.
   * @param value Its new content.
   * @returns The outcome, once the server has answered.
   * @example await client.write('user', 13, 'default', config);
   */
  public write(scope: TApplicationDataScope, version: number | string, path: string, value: unknown): Promise<ISkHttpResult<unknown>> {
    return this.enqueue(() => skHttpRequest(this.http, 'POST', this.url(scope, version, path), { body: value, timeout: WRITE_TIMEOUT_MS }));
  }

  /**
   * Applies JSON Patch operations to a file, all or nothing, through the write queue.
   *
   * @param scope Where the file is.
   * @param version The file's version.
   * @param operations The operations; their paths start at the file's top level.
   * @returns The outcome, once the server has answered.
   * @example await client.patch('user', 13, [{ op: 'remove', path: '/race-config' }]);
   */
  public patch(scope: TApplicationDataScope, version: number | string, operations: IJsonPatchOperation[]): Promise<ISkHttpResult<unknown>> {
    return this.enqueue(() => skHttpRequest(this.http, 'POST', this.url(scope, version), { body: operations, timeout: WRITE_TIMEOUT_MS }));
  }

  private url(scope: TApplicationDataScope, version: number | string, path = ''): string | null {
    return applicationDataUrl(this.discovery().v1Url, scope, version, path);
  }

  /** The session is over, or about to be: someone else took over, or nobody is there any more. */
  private over(): boolean {
    return this.destroyed || this.auth.identity() !== this.identity;
  }

  private enqueue<T>(send: () => Promise<ISkHttpResult<T>>): Promise<ISkHttpResult<T>> {
    // Checked when the write leaves, not when it is queued: the identity may change while it waits.
    const result = this.queue.then(async () => this.over() ? CANCELLED : send());
    this.queue = result;
    return result;
  }
}

import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinUrl, skHttpRequest, toSkHttpError, urlBesideV1Api } from './signalk-http-request.util';

describe('joinUrl', () => {
  it('puts exactly one slash between base and path', () => {
    expect(joinUrl('http://boat/signalk/v2/api/', '/history/values')).toBe('http://boat/signalk/v2/api/history/values');
    expect(joinUrl('http://boat/signalk/v2/api', 'history/values')).toBe('http://boat/signalk/v2/api/history/values');
  });

  it('keeps a trailing slash for an empty path', () => {
    expect(joinUrl('http://boat/signalk/v2/api', '')).toBe('http://boat/signalk/v2/api/');
  });
});

describe('urlBesideV1Api', () => {
  it.each([
    ['/v2/api/', 'http://boat:3000/signalk/v2/api/'],
    ['/v1/applicationData/', 'http://boat:3000/signalk/v1/applicationData/']
  ])('puts %s in place of /v1/api/', (replacement, expected) => {
    expect(urlBesideV1Api('http://boat:3000/signalk/v1/api/', replacement)).toBe(expected);
  });

  it('gives null without a v1 API URL', () => {
    expect(urlBesideV1Api(null, '/v2/api/')).toBeNull();
    expect(urlBesideV1Api('http://boat:3000/other/', '/v2/api/')).toBeNull();
  });
});

describe('toSkHttpError', () => {
  const httpError = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

  it.each([
    [400, 'invalid'],
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [501, 'unavailable'],
    [503, 'unavailable'],
    [500, 'server'],
    [502, 'server'],
  ])('maps status %i to %s', (status, reason) => {
    expect(toSkHttpError(httpError(status))).toMatchObject({ reason, statusCode: status });
  });

  it('maps status 0 to network', () => {
    expect(toSkHttpError(httpError(0)).reason).toBe('network');
  });

  it('maps a non-HTTP error to network', () => {
    expect(toSkHttpError(new Error('boom'))).toEqual({ reason: 'network', message: 'boom' });
  });

  it('reads the server message from a Signal K v2 error body', () => {
    const error = httpError(403, { state: 'FAILED', statusCode: 403, message: 'Unauthorised' });
    expect(toSkHttpError(error).message).toBe('Unauthorised');
  });

  it('reads the server message from a History API error body', () => {
    const error = httpError(501, { error: 'No history api provider configured' });
    expect(toSkHttpError(error).message).toBe('No history api provider configured');
  });

  it('drops inline HTML tags from a text message (Signal K 401 page)', () => {
    const error = httpError(401, "You do not have permission to view this resource, <a href='/admin/#/login'>Please Login</a>");
    expect(toSkHttpError(error).message).toBe('You do not have permission to view this resource, Please Login');
  });

  it('ignores an HTML error page as message', () => {
    const error = httpError(404, '<!DOCTYPE html><pre>Cannot GET /signalk/v2/api/x</pre>');
    expect(toSkHttpError(error).message).not.toContain('<');
  });
});

describe('skHttpRequest', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('returns no-endpoint without sending a request when there is no URL', async () => {
    const result = await skHttpRequest(http, 'GET', null);

    expect(result).toEqual({ ok: false, error: { reason: 'no-endpoint', message: 'No endpoint available' } });
    httpMock.expectNone(() => true);
  });

  it('returns the body and status on success', async () => {
    const promise = skHttpRequest<string[]>(http, 'GET', 'http://boat/a', { params: { duration: 'PT1H' } });
    const req = httpMock.expectOne(r => r.url === 'http://boat/a');
    expect(req.request.params.get('duration')).toBe('PT1H');
    req.flush(['x']);

    expect(await promise).toEqual({ ok: true, statusCode: 200, data: ['x'] });
  });

  it('sends the method and body', async () => {
    const promise = skHttpRequest(http, 'PUT', 'http://boat/a', { body: { value: 1 } });
    const req = httpMock.expectOne('http://boat/a');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ value: 1 });
    req.flush({ state: 'COMPLETED', statusCode: 200 });

    expect((await promise).ok).toBe(true);
  });

  it('gives the request its timeout', async () => {
    const promise = skHttpRequest(http, 'GET', 'http://boat/a', { timeout: 5000 });
    const req = httpMock.expectOne('http://boat/a');
    expect(req.request.timeout).toBe(5000);
    req.flush(null);

    expect((await promise).ok).toBe(true);
  });

  it('returns a normalized failure instead of throwing', async () => {
    const promise = skHttpRequest(http, 'POST', 'http://boat/a');
    httpMock.expectOne('http://boat/a').flush({ state: 'FAILED', statusCode: 403, message: 'Unauthorised' }, { status: 403, statusText: 'Forbidden' });

    expect(await promise).toEqual({ ok: false, error: { reason: 'forbidden', statusCode: 403, message: 'Unauthorised' } });
    expect(console.warn).toHaveBeenCalled();
  });

  it('returns bad-response when the validate guard refuses the body', async () => {
    const isList = (body: unknown): body is string[] => Array.isArray(body);
    const promise = skHttpRequest(http, 'GET', 'http://boat/a', { validate: isList });
    httpMock.expectOne('http://boat/a').flush({ not: 'a list' });

    const result = await promise;
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.reason).toBe('bad-response');
  });
});

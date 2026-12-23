import { HTTP_INTERCEPTORS, HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, afterEach } from 'vitest';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { AuthenticationInterceptor } from './authentication-interceptor';
import { AuthenticationService } from './authentication.service';
import { SignalKConnectionService } from '../services/signalk-connection.service';

describe('AuthenticationInterceptor', () => {
  const server = 'http://boat.local:3000';
  const deviceTokenToSend = signal<string | null>(null);
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    deviceTokenToSend.set(null);
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: AuthenticationService, useValue: { deviceTokenToSend } },
        { provide: SignalKConnectionService, useValue: { serverUrl: server } },
        { provide: HTTP_INTERCEPTORS, useClass: AuthenticationInterceptor, multi: true }
      ]
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const authorizationOf = (url: string): string | null => {
    http.get(url).subscribe();
    const req = httpMock.expectOne(url);
    req.flush({});
    return req.request.headers.get('authorization');
  };

  it('adds nothing for a signed-in user: the session cookie goes by itself', () => {
    expect(authorizationOf(`${server}/signalk/v1/api/`)).toBeNull();
  });

  it('adds the device token to requests to the Signal K server', () => {
    deviceTokenToSend.set('device-token');
    expect(authorizationOf(`${server}/signalk/v1/api/`)).toBe('JWT device-token');
  });

  it('D11 leaves the session cookie out with the device token, so a user signed in elsewhere does not replace the device', () => {
    deviceTokenToSend.set('device-token');
    http.get(`${server}/signalk/v1/api/`).subscribe();
    const req = httpMock.expectOne(`${server}/signalk/v1/api/`);
    req.flush({});
    expect(req.request.credentials).toBe('omit');
  });

  it('R4 leaves alone a request made as someone else than this device', () => {
    deviceTokenToSend.set('device-token');
    http.get(`${server}/signalk/v1/api/`, { credentials: 'omit', headers: { authorization: 'JWT crew-token' } }).subscribe();
    const req = httpMock.expectOne(`${server}/signalk/v1/api/`);
    req.flush({});
    expect(req.request.headers.get('authorization')).toBe('JWT crew-token');
  });

  it('keeps the session cookie for a signed-in user', () => {
    http.get(`${server}/signalk/v1/api/`).subscribe();
    const req = httpMock.expectOne(`${server}/signalk/v1/api/`);
    req.flush({});
    expect(req.request.credentials).toBeUndefined();
  });

  it('never sends the device token to another site', () => {
    deviceTokenToSend.set('device-token');
    expect(authorizationOf('https://tiles.example.com/1/2/3.png')).toBeNull();
  });
});

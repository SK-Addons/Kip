import { Injectable, inject } from '@angular/core';
import { HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { AuthenticationService } from './authentication.service';
import { SignalKConnectionService } from '../services/signalk-connection.service';

/**
 * Adds the device access token to requests to the Signal K server when no user is signed in.
 * A signed-in user needs nothing here: the browser sends the server's session cookie with every
 * request to the server that serves KIP. Other sites never get the token.
 *
 * With the token, the request leaves the session cookie out: the server reads the cookie first, so a
 * user signed in to the Admin UI in another tab would otherwise replace the device (D11 in
 * `session-scenarios.md`). This needs HttpClient's fetch backend, which honours `credentials`.
 */
@Injectable()
export class AuthenticationInterceptor implements HttpInterceptor {
  private readonly auth = inject(AuthenticationService);
  private readonly connection = inject(SignalKConnectionService);

  intercept(req: HttpRequest<unknown>, next: HttpHandler) {
    const token = this.auth.deviceTokenToSend();
    // A request that already leaves the cookie out says itself whom it is for (`SignInCheckService`).
    if (!token || req.credentials === 'omit' || !this.isToServer(req.url)) {
      return next.handle(req);
    }
    return next.handle(req.clone({ headers: req.headers.set('authorization', `JWT ${token}`), credentials: 'omit' }));
  }

  private isToServer(url: string): boolean {
    try {
      return new URL(url, this.connection.serverUrl).origin === this.connection.serverUrl;
    } catch {
      return false;
    }
  }
}

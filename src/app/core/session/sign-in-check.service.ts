import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { checked, loadFromServer } from '../config/config-loader';
import type { ISkLoginStatus, TSkUserLevel } from '../interfaces/signalk-auth.interfaces';
import type { ISkHttpError } from '../interfaces/signalk-http.interfaces';
import { applicationDataUrl } from '../services/application-data-api-client.service';
import { DialogService } from '../services/dialog.service';
import { SignalKConnectionService } from '../services/signalk-connection.service';
import { skHttpRequest } from '../services/signalk-http-request.util';
import { AuthenticationService, levelCanWrite, LOGIN_PATH, LOGIN_STATUS_PATH } from './authentication.service';
import { StartupRetryService } from './startup-retry.service';

/** Longest wait for each answer: the sign-in itself does not depend on them. */
const LOOK_TIMEOUT_MS = 10_000;

/** How a checked sign-in ended: 'canceled' changed nothing; an error is the server's, such as a wrong password. */
export type TCheckedSignIn = 'signed-in' | 'canceled' | ISkHttpError;

/**
 * Signs a user in while KIP runs, after a look at their configuration (R4 in `session-scenarios.md`).
 * The sign-in replaces the browser's session cookie, and KIP keeps no password to go back. So KIP first signs in on the
 * side, with requests that neither send nor take the cookie, and asks its question while canceling still changes
 * nothing. The token of that sign-in lives for these requests only.
 *
 * @example if (await signInCheck.signIn(username, password, () => dialogIsOpen()) === 'signed-in') close();
 */
@Service()
export class SignInCheckService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthenticationService);
  private readonly connection = inject(SignalKConnectionService);
  private readonly dialogs = inject(DialogService);
  private readonly retry = inject(StartupRetryService);
  /** Who agreed to start fresh: their session does not ask again. */
  private agreed: string | null = null;

  /**
   * Signs in, and first asks what to do about a configuration KIP cannot use.
   *
   * @param username Signal K user name.
   * @param password Its password.
   * @param wanted Whether the user still wants it: they may close the sign-in while KIP looks.
   * @returns How it ended.
   */
  public async signIn(username: string, password: string, wanted: () => boolean): Promise<TCheckedSignIn> {
    this.agreed = null;
    const question = await this.lookAhead(username, password);
    if (!wanted()) return 'canceled';
    if (question) {
      // Someone else signing in meanwhile, in another tab, is a no too.
      if (!await this.retry.answer(this.dialogs.openStartFreshDialog(question.why, 'server'))) return 'canceled';
      this.agreed = question.identity;
    }
    const failure = await this.auth.login(username, password);
    if (failure) this.agreed = null;
    return failure ?? 'signed-in';
  }

  /**
   * Whether someone already agreed to start fresh, at their sign-in. Asked once.
   *
   * @param identity Who (`AuthenticationService.identity`).
   * @returns True when they did.
   * @example if (!signInCheck.takeAgreement(auth.identity())) await ask();
   */
  public takeAgreement(identity: string): boolean {
    const agreed = this.agreed === identity;
    this.agreed = null;
    return agreed;
  }

  /**
   * Looks at a user's configuration without touching the browser's session.
   *
   * @returns Why KIP cannot use it, and whose it is. Null when there is nothing to ask, or when it cannot be looked at
   *   now: the sign-in then says what is wrong.
   */
  private async lookAhead(username: string, password: string): Promise<{ why: string; identity: string } | null> {
    const login = await skHttpRequest<{ token?: string }>(this.http, 'POST', this.connection.serverUrl + LOGIN_PATH,
      { body: { username, password }, as: null, timeout: LOOK_TIMEOUT_MS });
    const token = login.ok ? login.data?.token : null;
    if (!token) return null;

    // What the session's start would find, read as the new user.
    const v1Url = this.connection.serverServiceEndpoint$.value.httpServiceUrl;
    const found = checked(await loadFromServer({
      waitUntilReady: () => Promise.resolve(true),
      read: (scope, version, path) => skHttpRequest(this.http, 'GET', applicationDataUrl(v1Url, scope, version, path),
        { as: token, timeout: LOOK_TIMEOUT_MS, absent: `nothing there for ${username}` })
    }));
    if (found.kind !== 'unusable') return null;

    const status = await skHttpRequest<ISkLoginStatus>(this.http, 'GET', this.connection.serverUrl + LOGIN_STATUS_PATH, { as: token, timeout: LOOK_TIMEOUT_MS });
    // Read-only: there is nothing to replace, and nothing to agree to.
    if (!status.ok || !levelCanWrite((status.data?.userLevel ?? null) as TSkUserLevel | null)) return null;
    const identity = `user:${status.data?.username ?? username}`;
    // The user already there: signing in again starts no other session.
    return identity === this.auth.identity() ? null : { why: found.why, identity };
  }
}

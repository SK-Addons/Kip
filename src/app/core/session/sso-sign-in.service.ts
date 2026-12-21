import { Service } from '@angular/core';
import { ssoSignInUrl } from './sso-sign-in.util';
import type { ISsoInfo } from '../interfaces/signalk-auth.interfaces';

/** sessionStorage key: automatic SSO attempts made in this tab (E11). */
const AUTO_ATTEMPTS_KEY = 'kipSsoAutoAttempts';
/** Automatic attempts allowed per tab before KIP shows the sign-in dialog instead. */
const MAX_AUTO_ATTEMPTS = 3;

/**
 * How an automatic SSO sign-in went: the page is leaving for the provider, or KIP must show the sign-in
 * dialog because it runs in an iframe or the tab's attempts are spent.
 */
export type TSsoAutoOutcome = 'redirected' | 'framed' | 'exhausted';

/**
 * Sends the page to the server's SSO sign-in (D13, D14 in `session-scenarios.md`). The server signs
 * the user in with the provider, sets its session cookie, and sends the page back to where KIP was.
 * Automatic sign-in is limited per tab, so a sign-in that never sticks cannot loop.
 *
 *
 * @example
 * if (sso.autoSignIn(session.sso) === 'redirected') return; // the page is leaving
 */
@Service()
export class SsoSignInService {
  /**
   * Starts an SSO sign-in by itself, when the server asks for it (D14). Not in an iframe (the provider
   * refuses to show there), and not past the tab's attempts.
   *
   * @param sso The server's SSO settings.
   * @returns 'redirected' when the page is leaving for the provider.
   */
  public autoSignIn(sso: ISsoInfo): TSsoAutoOutcome {
    if (this.isFramed()) return 'framed';
    const attempts = this.readAttempts();
    if (attempts === null || attempts >= MAX_AUTO_ATTEMPTS) return 'exhausted';
    if (!this.writeAttempts(attempts + 1)) return 'exhausted';
    this.navigate(this.signInUrl(sso), false);
    return 'redirected';
  }

  /**
   * Starts an SSO sign-in the user asked for: the automatic attempts start over. In an iframe, the whole
   * window leaves for the provider.
   *
   * @param sso The server's SSO settings.
   */
  public signIn(sso: ISsoInfo): void {
    this.resetAutoAttempts();
    this.navigate(this.signInUrl(sso), this.isFramed());
  }

  /** A session came back: the automatic attempts start over. */
  public resetAutoAttempts(): void {
    try {
      sessionStorage.removeItem(AUTO_ATTEMPTS_KEY);
    } catch {
      // Storage blocked: nothing kept, nothing to reset.
    }
  }

  protected isFramed(): boolean {
    try {
      return window.self !== window.top;
    } catch {
      return true; // a cross-origin parent hides window.top
    }
  }

  /**
   * Sends the page, or the whole window when KIP is in an iframe, to the given address. Replaces the
   * history entry, so Back does not land on a page that leaves again.
   */
  protected navigate(url: string, wholeWindow: boolean): void {
    const target = wholeWindow ? window.top ?? window : window;
    target.location.replace(url);
  }

  private signInUrl(sso: ISsoInfo): string {
    const { pathname, search, hash, origin } = window.location;
    return ssoSignInUrl(sso.loginUrl ?? '', pathname + search + hash, origin);
  }

  /** Attempts made in this tab; null when the tab cannot keep the count (then no automatic sign-in). */
  private readAttempts(): number | null {
    try {
      const count = Number.parseInt(sessionStorage.getItem(AUTO_ATTEMPTS_KEY) ?? '0', 10);
      return Number.isFinite(count) && count > 0 ? count : 0;
    } catch {
      return null;
    }
  }

  /** Saves the count and reads it back: a storage that drops writes would let a loop run forever. */
  private writeAttempts(count: number): boolean {
    try {
      sessionStorage.setItem(AUTO_ATTEMPTS_KEY, String(count));
      return sessionStorage.getItem(AUTO_ATTEMPTS_KEY) === String(count);
    } catch {
      return false;
    }
  }
}

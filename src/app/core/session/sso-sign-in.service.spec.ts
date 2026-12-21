import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SsoSignInService } from './sso-sign-in.service';
import type { ISsoInfo } from '../interfaces/signalk-auth.interfaces';

const sso: ISsoInfo = { enabled: true, autoLogin: true, loginUrl: '/signalk/v1/auth/oidc/login', providerName: 'SSO' };

/** Records where the page would go, instead of leaving it. */
class TestSsoSignInService extends SsoSignInService {
  public framed = false;
  public readonly visits: { url: string; wholeWindow: boolean }[] = [];
  protected override isFramed(): boolean {
    return this.framed;
  }
  protected override navigate(url: string, wholeWindow: boolean): void {
    this.visits.push({ url, wholeWindow });
  }
}

describe('SsoSignInService', () => {
  let service: TestSsoSignInService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: SsoSignInService, useClass: TestSsoSignInService }] });
    service = TestBed.inject(SsoSignInService) as TestSsoSignInService;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('D13 sends the page to the server SSO login, with the current page as the way back', () => {
    service.signIn(sso);
    const { pathname, search, hash } = window.location;
    expect(service.visits).toEqual([{
      url: `/signalk/v1/auth/oidc/login?redirect=${encodeURIComponent(pathname + search + hash)}`,
      wholeWindow: false
    }]);
  });

  it('E11 stops automatic sign-in after 3 attempts in the tab', () => {
    const outcomes = [1, 2, 3, 4].map(() => service.autoSignIn(sso));
    expect(outcomes).toEqual(['redirected', 'redirected', 'redirected', 'exhausted']);
    expect(service.visits).toHaveLength(3);
  });

  it('E11 starts the attempts over after a sign-in the user asked for, or a session that came back', () => {
    [1, 2, 3].forEach(() => service.autoSignIn(sso));
    service.signIn(sso);
    expect(service.autoSignIn(sso)).toBe('redirected');

    [1, 2].forEach(() => service.autoSignIn(sso));
    service.resetAutoAttempts();
    expect(service.autoSignIn(sso)).toBe('redirected');
  });

  it('D14 makes no automatic attempt when the tab cannot keep the count', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(service.autoSignIn(sso)).toBe('exhausted');
    expect(service.visits).toHaveLength(0);
  });

  it('D14 never signs in by itself inside an iframe; a sign-in the user asks for opens in the whole window', () => {
    service.framed = true;
    expect(service.autoSignIn(sso)).toBe('framed');
    expect(service.visits).toHaveLength(0);

    service.signIn(sso);
    expect(service.visits[0].wholeWindow).toBe(true);
  });
});

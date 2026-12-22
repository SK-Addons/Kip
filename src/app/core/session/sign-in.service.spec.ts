import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInService } from './sign-in.service';
import { AuthenticationService } from './authentication.service';
import { SsoSignInService } from './sso-sign-in.service';
import { LocalConfigService } from '../config/local-config.service';
import { DialogService } from '../services/dialog.service';
import type { ISession } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';

describe('SignInService', () => {
  const session = signal<ISession>(sessionOf('anonymous'));
  const signInExpected = signal(true);
  const openSignInDialog = vi.fn().mockReturnValue(of(undefined));
  const autoSignIn = vi.fn().mockReturnValue('redirected');
  let service: SignInService;

  beforeEach(() => {
    session.set(sessionOf('anonymous'));
    signInExpected.set(true);
    openSignInDialog.mockClear();
    autoSignIn.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { session } },
        { provide: LocalConfigService, useValue: { signInExpected, setSignInExpected: vi.fn() } },
        { provide: DialogService, useValue: { openSignInDialog } },
        { provide: SsoSignInService, useValue: { autoSignIn, signIn: vi.fn() } }
      ]
    });
    service = TestBed.inject(SignInService);
  });

  it('D18 opens the sign-in dialog when nobody is signed in and this display expects a user', async () => {
    await service.signInIfExpected();
    expect(openSignInDialog).toHaveBeenCalledWith(false);
  });

  it('D18 asks nothing of a signed-in user, or of a display that continues without signing in', async () => {
    session.set(sessionOf('user', { level: 'admin' }));
    await service.signInIfExpected();
    session.set(sessionOf('anonymous'));
    signInExpected.set(false);
    await service.signInIfExpected();

    expect(openSignInDialog).not.toHaveBeenCalled();
  });

  it('D14 goes to the provider by itself when the server asks for automatic SSO', async () => {
    session.set(sessionOf('anonymous', { sso: { enabled: true, autoLogin: true, loginUrl: '/signalk/v1/auth/oidc/login', providerName: 'SSO' } }));

    await service.signInIfExpected();

    expect(autoSignIn).toHaveBeenCalled();
    expect(openSignInDialog).not.toHaveBeenCalled();
  });
});

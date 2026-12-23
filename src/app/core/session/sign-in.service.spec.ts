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
  const setSignInExpected = vi.fn();
  const openSignInDialog = vi.fn();
  const ssoSignIn = vi.fn();

  const signIn = (result: 'signed-in' | 'sso' | undefined): Promise<void> => {
    openSignInDialog.mockReturnValue(of(result));
    return TestBed.inject(SignInService).signIn();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { session } },
        { provide: LocalConfigService, useValue: { setSignInExpected } },
        { provide: DialogService, useValue: { openSignInDialog } },
        { provide: SsoSignInService, useValue: { signIn: ssoSignIn } }
      ]
    });
  });

  it.each(['signed-in', undefined] as const)('L-B1 L-B3 opens the dialog over KIP, and leaves the rest to who follows the identity (%s)', async result => {
    await signIn(result);

    expect(openSignInDialog).toHaveBeenCalledWith(false);
    expect(ssoSignIn).not.toHaveBeenCalled();
  });

  it('L-B7 D13 sends the page to the SSO provider when the user chooses it', async () => {
    await signIn('sso');

    expect(setSignInExpected).toHaveBeenCalledWith(true);
    expect(ssoSignIn).toHaveBeenCalledWith(session().sso);
  });
});

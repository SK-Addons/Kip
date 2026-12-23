import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LocalConfigService } from '../config/local-config.service';
import { DialogService } from '../services/dialog.service';
import { AuthenticationService } from './authentication.service';
import { SsoSignInService } from './sso-sign-in.service';

/**
 * Signs in while KIP runs: the Session block's Sign in and Switch user. A sign-in with the form changes the identity,
 * and `SessionScopeService` follows it; with SSO the page leaves for the provider and comes back signed in (D13).
 *
 * @example await inject(SignInService).signIn();
 */
@Service()
export class SignInService {
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly dialogs = inject(DialogService);
  private readonly sso = inject(SsoSignInService);

  /**
   * Opens the sign-in dialog over KIP.
   *
   * @returns Settles once the dialog closes, or the page leaves for the SSO provider.
   */
  public async signIn(): Promise<void> {
    if (await firstValueFrom(this.dialogs.openSignInDialog(false)) !== 'sso') return;
    this.localConfig.setSignInExpected(true);
    this.sso.signIn(this.auth.session().sso);
  }
}

import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { AuthenticationService } from '../../../core/services/authentication.service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SignalKConnectionService } from '../../../core/services/signalk-connection.service';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';

/**
 * Sign-in page: a Signal K user and password. The server keeps the session in its cookie; KIP
 * restarts once the user is signed in (`AuthenticationService.identityChanged$`), to load the
 * user's configuration.
 */
@Component({
  selector: 'login-page',
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.scss',
  imports: [ReactiveFormsModule, MatButton, MatError, MatFormField, MatIcon, MatInput, MatLabel]
})
export class LoginPageComponent {
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private readonly dashboard = inject(DashboardService);
  private readonly connection = inject(SignalKConnectionService);

  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: Validators.required }),
    password: new FormControl('', { nonNullable: true, validators: Validators.required })
  });
  protected readonly signingIn = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Continuing without an account is offered only when the server lets anyone read. */
  protected readonly canContinueWithoutSignIn = computed(() => this.auth.session().anonymousReadAllowed);
  /** Diagnostic line under the card: server version and address. */
  protected readonly serverInfo = this.describeServer();

  constructor() {
    // Nothing to sign in to when the server's security is off. A display with a device access token
    // stays the device until its token is removed. A signed-in user may come here to sign in as
    // someone else: the new sign-in replaces the session cookie.
    effect(() => {
      const kind = this.auth.session().kind;
      if (kind === 'open' || kind === 'device') {
        untracked(() => this.dashboard.navigateToActive());
      }
    });
  }

  protected async signIn(): Promise<void> {
    if (this.form.invalid || this.signingIn()) return;
    this.signingIn.set(true);
    this.error.set(null);
    this.settings.setSignInExpected(true);
    const { username, password } = this.form.getRawValue();
    const failure = await this.auth.login(username, password);
    this.signingIn.set(false);
    if (failure) {
      this.error.set(this.messageFor(failure));
      this.form.controls.password.setErrors({ signIn: true });
    }
    // On success the session changes and KIP restarts with the user's configuration.
  }

  protected continueWithoutSignIn(): void {
    this.settings.setSignInExpected(false);
    this.dashboard.navigateToActive();
  }

  private describeServer(): string {
    const version = this.connection.serverVersion$.getValue();
    const host = new URL(this.connection.serverUrl).host;
    return version ? `Signal K server ${version} · ${host}` : host;
  }

  private messageFor(failure: ISkHttpError): string {
    switch (failure.reason) {
      case 'unauthorized': return 'Wrong user or password.';
      case 'network': return 'Cannot reach the Signal K server.';
      default: return failure.message || 'Sign-in failed.';
    }
  }
}

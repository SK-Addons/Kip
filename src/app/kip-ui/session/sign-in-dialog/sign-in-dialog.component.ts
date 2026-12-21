import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { AuthenticationService } from '../../../core/services/authentication.service';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';

/** How the sign-in dialog is opened. */
export interface ISignInDialogData {
  /**
   * KIP is still starting: the dialog shows over the startup spinner, cannot be closed, and offers
   * "Continue without signing in" when the server allows it.
   */
  startup: boolean;
}

/**
 * How the sign-in dialog closed: signed in, continuing without an account, or asking for device access
 * (both at startup only). Undefined: closed.
 */
export type TSignInDialogResult = 'signed-in' | 'continue' | 'request-device' | undefined;

/**
 * Signs in with a Signal K user and password. The server keeps the session in its cookie; the caller
 * restarts KIP to load the user's configuration. Opened at startup (over the startup spinner, cannot
 * be closed) or from the Session block (Sign in, Switch user).
 */
@Component({
  selector: 'sign-in-dialog',
  templateUrl: './sign-in-dialog.component.html',
  styleUrl: './sign-in-dialog.component.scss',
  imports: [
    ReactiveFormsModule, MatButton, MatIconButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle,
    MatFormField, MatIcon, MatInput, MatLabel
  ]
})
export class SignInDialogComponent {
  private readonly auth = inject(AuthenticationService);
  private readonly dialogRef = inject<MatDialogRef<SignInDialogComponent, TSignInDialogResult>>(MatDialogRef);
  protected readonly data = inject<ISignInDialogData>(MAT_DIALOG_DATA);

  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: Validators.required }),
    password: new FormControl('', { nonNullable: true, validators: Validators.required })
  });
  protected readonly signingIn = signal(false);
  protected readonly error = signal<string | null>(null);

  /** At startup, continuing without an account is offered only when the server lets anyone read. */
  protected readonly canContinueWithoutSignIn = computed(() => this.data.startup && this.auth.session().anonymousReadAllowed);
  /**
   * At startup, on a server without anonymous read, device access is the only way in for a fixed display:
   * offered when the server accepts requests (D12).
   */
  protected readonly canRequestDeviceAccess = computed(() => {
    const session = this.auth.session();
    return this.data.startup && !session.anonymousReadAllowed && session.deviceAccessRequestsAllowed;
  });

  protected async signIn(): Promise<void> {
    if (this.form.invalid || this.signingIn()) return;
    this.signingIn.set(true);
    this.error.set(null);
    const { username, password } = this.form.getRawValue();
    const failure = await this.auth.login(username, password);
    this.signingIn.set(false);
    if (failure) {
      this.error.set(this.messageFor(failure));
      return;
    }
    this.dialogRef.close('signed-in');
  }

  protected continueWithoutSignIn(): void {
    this.dialogRef.close('continue');
  }

  protected requestDeviceAccess(): void {
    this.dialogRef.close('request-device');
  }

  private messageFor(failure: ISkHttpError): string {
    switch (failure.reason) {
      case 'unauthorized': return 'Wrong user or password. Try again.';
      case 'network': return 'Cannot reach the Signal K server.';
      default: return failure.message || 'Sign-in failed.';
    }
  }
}

import { Component, ElementRef, Injector, afterNextRender, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogState, MatDialogTitle } from '@angular/material/dialog';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { SignInCheckService } from '../../../core/session/sign-in-check.service';
import { ssoProviderName } from '../../../core/session/sso-sign-in.util';
import type { ISkHttpError } from '../../../core/interfaces/signalk-http.interfaces';

/** How the sign-in dialog is opened. */
export interface ISignInDialogData {
  /**
   * KIP is still starting: the dialog shows over the startup spinner, cannot be closed, and offers
   * "Continue without signing in" when the server allows it.
   */
  startup: boolean;
  /** At startup, why the user must sign in again. */
  notice?: string;
}

/**
 * How the sign-in dialog closed: signed in, signing in with SSO (the caller sends the page to the
 * provider), continuing without an account, or asking for device access (both at startup only).
 * Undefined: closed.
 */
export type TSignInDialogResult = 'signed-in' | 'sso' | 'continue' | 'request-device' | undefined;

/**
 * Signs in with a Signal K user and password, or offers SSO first when the server has it (D13). The
 * server keeps the session in its cookie; KIP then loads the user's session.
 * Opened at startup (over the startup spinner, cannot be closed) or from the Sign-in section (Sign in,
 * Switch user).
 */
@Component({
  selector: 'sign-in-dialog',
  templateUrl: './sign-in-dialog.component.html',
  styleUrl: './sign-in-dialog.component.scss',
  imports: [
    ReactiveFormsModule, MatButton, MatIconButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle,
    MatDivider, MatError, MatFormField, MatIcon, MatInput, MatLabel, NgTemplateOutlet
  ]
})
export class SignInDialogComponent {
  private readonly auth = inject(AuthenticationService);
  private readonly signInCheck = inject(SignInCheckService);
  private readonly dialogRef = inject<MatDialogRef<SignInDialogComponent, TSignInDialogResult>>(MatDialogRef);
  protected readonly data = inject<ISignInDialogData>(MAT_DIALOG_DATA);
  private readonly injector = inject(Injector);
  private readonly usernameInput = viewChild<ElementRef<HTMLInputElement>>('username');

  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: Validators.required }),
    password: new FormControl('', { nonNullable: true, validators: Validators.required })
  });
  protected readonly signingIn = signal(false);
  /** The server's SSO provider, when it offers SSO sign-in. */
  protected readonly ssoProvider = computed(() => {
    const sso = this.auth.session().sso;
    return sso.enabled ? ssoProviderName(sso) : null;
  });
  /** With SSO, the form shows once the user chooses a Signal K account. */
  protected readonly showForm = linkedSignal(() => this.ssoProvider() === null);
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
    // Someone else is signed in: a new user whose configuration KIP cannot use may still change nothing (R4).
    const outcome = this.data.startup
      ? await this.auth.login(username, password) ?? 'signed-in'
      : await this.signInCheck.signIn(username, password, () => this.dialogRef.getState() === MatDialogState.OPEN);
    this.signingIn.set(false);
    if (typeof outcome === 'object') {
      this.error.set(this.messageFor(outcome));
      return;
    }
    this.dialogRef.close(outcome === 'signed-in' ? outcome : undefined);
  }

  protected useSignalKAccount(): void {
    this.showForm.set(true);
    // The button that had the focus is gone: the form starts at the user field.
    afterNextRender(() => this.usernameInput()?.nativeElement.focus(), { injector: this.injector });
  }

  private messageFor({ reason, statusCode = 0, message }: ISkHttpError): string {
    if (reason === 'unauthorized') return 'Wrong user or password. Try again.';
    // 502 and 504 come from a proxy in front of the server, which got no answer from it either.
    if (reason === 'network' || statusCode === 502 || statusCode === 504) {
      return 'Cannot reach the Signal K server. Check that it is running, then try again.';
    }
    if (statusCode >= 500) return 'The Signal K server has a problem and could not sign you in. Try again in a moment.';
    return message || 'Sign-in failed.';
  }
}

import { Component, inject, linkedSignal, resource, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { disabled, form, FormField, required, validate } from '@angular/forms/signals';
import { MatButton, MatIconButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { LocalConfigService } from '../../../core/config/local-config.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { InvalidErrorStateMatcher } from '../../../widget-kit/options/invalid-error-state-matcher';

/** How the device access dialog is opened. */
export interface IDeviceAccessDialogData {
  /** KIP is still starting: its pages, help included, are not there yet, so the help link is left out. */
  startup: boolean;
}

/**
 * Says what device access is before KIP sends a request, with a link to the Device Access help (how it gets approved,
 * what each access level allows), and asks for the name of this device (U-A4, D20): the request carries it, so the
 * administrator tells the devices apart. Sending keeps the name on this device and closes with it; closing otherwise
 * gives null. While an earlier request of this device still waits, the name is that request's and cannot change: the
 * new request waits on it.
 */
@Component({
  selector: 'device-access-dialog',
  templateUrl: './device-access-dialog.component.html',
  styleUrl: './device-access-dialog.component.scss',
  imports: [
    FormField, MatButton, MatIconButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatDivider,
    MatError, MatFormField, MatHint, MatIcon, MatInput, MatLabel
  ],
  providers: [{ provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher }]
})
export class DeviceAccessDialogComponent {
  protected readonly data = inject<IDeviceAccessDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DeviceAccessDialogComponent, string | null>>(MatDialogRef);
  private readonly router = inject(Router);
  private readonly localConfig = inject(LocalConfigService);
  private readonly auth = inject(AuthenticationService);

  /** The name of this device's earlier request that still waits; null when none waits; undefined while KIP checks. */
  protected readonly waitingName = resource({
    loader: () => this.auth.waitingAccessRequestName(this.localConfig.kipUUID())
  });

  private readonly model = linkedSignal(() => {
    const waiting = this.waitingName.value();
    return { deviceName: waiting ?? untracked(this.localConfig.deviceName) };
  });

  protected readonly form = form(this.model, path => {
    required(path.deviceName, { message: 'This field is required.' });
    validate(path.deviceName, ({ value }) =>
      value() && !value().trim() ? { kind: 'blank', message: 'This field is required.' } : undefined);
    disabled(path.deviceName, () => this.waitingName.value() !== null);
  });

  /** Keeps the name on this device, and closes to send the request under it. */
  protected send(): void {
    if (this.waitingName.isLoading() || this.form().invalid()) return;
    const name = this.form.deviceName().value().trim();
    this.localConfig.setDevice({ deviceName: name });
    this.dialogRef.close(name);
  }

  /** Closes without sending, and shows the Device Access help page. */
  protected openHelp(): void {
    this.dialogRef.close(null);
    void this.router.navigate(['/help', 'device-access.md']);
  }
}

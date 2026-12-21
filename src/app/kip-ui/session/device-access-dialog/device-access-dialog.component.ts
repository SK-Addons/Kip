import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';

/** How the device access dialog is opened. */
export interface IDeviceAccessDialogData {
  /** KIP is still starting: its pages, help included, are not there yet, so the help link is left out. */
  startup: boolean;
}

/**
 * Says what device access is before KIP sends a request, with a link to the Device Access help (how it gets approved,
 * what each access level allows). Closes with true to send the request.
 */
@Component({
  selector: 'device-access-dialog',
  templateUrl: './device-access-dialog.component.html',
  styleUrl: './device-access-dialog.component.scss',
  imports: [
    MatButton, MatIconButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatDivider, MatIcon
  ]
})
export class DeviceAccessDialogComponent {
  protected readonly data = inject<IDeviceAccessDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DeviceAccessDialogComponent, boolean>>(MatDialogRef);
  private readonly router = inject(Router);

  /** Closes without sending, and shows the Device Access help page. */
  protected openHelp(): void {
    this.dialogRef.close(false);
    void this.router.navigate(['/help', 'device-access.md']);
  }
}

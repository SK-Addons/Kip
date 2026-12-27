import { Component, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';

/** The name a device with device access is about to take. */
export interface IRenameDeviceDialogData {
  newName: string;
}

/**
 * Says what renaming a device with device access does before KIP sends the request (U-A6): Signal K knows the device
 * by the name of its access request, so a new name is a new request, to approve again. Closes with true for Send
 * request, false otherwise.
 */
@Component({
  selector: 'rename-device-dialog',
  templateUrl: './rename-device-dialog.component.html',
  styleUrl: './rename-device-dialog.component.scss',
  imports: [MatButton, MatIconButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatDivider, MatIcon]
})
export class RenameDeviceDialogComponent {
  protected readonly data = inject<IRenameDeviceDialogData>(MAT_DIALOG_DATA);
}

import { Component } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';

/**
 * Explains a device access request before KIP sends it: how it gets approved, then what each access
 * level lets the device do. Closes with true to send the request.
 */
@Component({
  selector: 'device-access-dialog',
  templateUrl: './device-access-dialog.component.html',
  styleUrl: './device-access-dialog.component.scss',
  imports: [
    MatButton, MatIconButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatDivider, MatIcon
  ]
})
export class DeviceAccessDialogComponent {}

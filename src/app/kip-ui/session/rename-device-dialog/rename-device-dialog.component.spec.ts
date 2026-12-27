import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { RenameDeviceDialogComponent } from './rename-device-dialog.component';

describe('RenameDeviceDialogComponent', () => {
  it('U-A6 says that the new name is a new request to approve, and that the device keeps its access meanwhile', async () => {
    TestBed.configureTestingModule({
      imports: [RenameDeviceDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { newName: 'Helm' } },
        { provide: MatDialogRef, useValue: { close: () => undefined } }
      ]
    });
    const fixture = TestBed.createComponent(RenameDeviceDialogComponent);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('To call it "Helm", KIP sends a new request');
    expect(text).toContain('this device keeps its access and its configuration');
  });
});

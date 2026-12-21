import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DeviceAccessDialogComponent } from './device-access-dialog.component';

describe('DeviceAccessDialogComponent', () => {
  const dialogRef = { close: vi.fn() };
  const router = { navigate: vi.fn().mockResolvedValue(true) };

  const open = (startup: boolean): HTMLElement => {
    dialogRef.close.mockClear();
    router.navigate.mockClear();
    TestBed.configureTestingModule({
      imports: [DeviceAccessDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { startup } },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: Router, useValue: router }
      ]
    });
    const fixture = TestBed.createComponent(DeviceAccessDialogComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('U-A4 links to the Device Access help, closing without sending the request', () => {
    open(false).querySelector<HTMLButtonElement>('button[data-action="help"]')?.click();

    expect(dialogRef.close).toHaveBeenCalledWith(false);
    expect(router.navigate).toHaveBeenCalledWith(['/help', 'device-access.md']);
  });

  it('D12 leaves the help link out at startup, when KIP has no pages yet', () => {
    expect(open(true).querySelector('button[data-action="help"]')).toBeNull();
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DeviceAccessDialogComponent } from './device-access-dialog.component';
import { LocalConfigService } from '../../../core/config/local-config.service';
import { AuthenticationService } from '../../../core/session/authentication.service';

describe('DeviceAccessDialogComponent', () => {
  const dialogRef = { close: vi.fn() };
  const router = { navigate: vi.fn().mockResolvedValue(true) };
  const localConfig = { kipUUID: signal('kip-1'), deviceName: signal(''), setDevice: vi.fn() };
  const auth = { waitingAccessRequestName: vi.fn() };
  let fixture: ReturnType<typeof TestBed.createComponent<DeviceAccessDialogComponent>>;

  const open = async (startup: boolean, deviceName = '', waitingName: string | null = null): Promise<HTMLElement> => {
    dialogRef.close.mockClear();
    router.navigate.mockClear();
    localConfig.setDevice.mockClear();
    localConfig.deviceName.set(deviceName);
    auth.waitingAccessRequestName.mockResolvedValue(waitingName);
    TestBed.configureTestingModule({
      imports: [DeviceAccessDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { startup } },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: Router, useValue: router },
        { provide: LocalConfigService, useValue: localConfig },
        { provide: AuthenticationService, useValue: auth }
      ]
    });
    fixture = TestBed.createComponent(DeviceAccessDialogComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };

  it('U-A4 links to the Device Access help, closing without sending the request', async () => {
    (await open(false)).querySelector<HTMLButtonElement>('button[data-action="help"]')?.click();

    expect(dialogRef.close).toHaveBeenCalledWith(null);
    expect(router.navigate).toHaveBeenCalledWith(['/help', 'device-access.md']);
  });

  it('U-A4 D20 asks for the name of this device, filled in when it has one, and sends the request under it', async () => {
    const element = await open(false, 'Mast');
    const name = element.querySelector('input') as HTMLInputElement;
    expect(name.value).toBe('Mast');

    name.value = ' Helm ';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('button[data-action="send-request"]')?.click();

    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm' });
    expect(dialogRef.close).toHaveBeenCalledWith('Helm');
  });

  it('U-A4 waits for a name before it sends the request, and says so at once', async () => {
    const element = await open(false);

    expect(element.querySelector<HTMLButtonElement>('button[data-action="send-request"]')?.disabled).toBe(true);
    expect(element.querySelector('mat-error')?.textContent).toContain('This field is required.');
  });

  it('U-A4 takes a name of spaces only for no name', async () => {
    const element = await open(false);
    const name = element.querySelector('input') as HTMLInputElement;
    name.value = '   ';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(element.querySelector<HTMLButtonElement>('button[data-action="send-request"]')?.disabled).toBe(true);
    expect(element.querySelector('mat-error')?.textContent).toContain('This field is required.');
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('U-A4 keeps the name of an earlier request that still waits: the new request waits on it', async () => {
    const element = await open(false, 'Helm', 'Mast');
    const name = element.querySelector('input') as HTMLInputElement;

    expect(auth.waitingAccessRequestName).toHaveBeenCalledWith('kip-1');
    expect(name.value).toBe('Mast');
    expect(name.disabled).toBe(true);
    expect(element.querySelector('mat-hint')?.textContent).toContain('already waits for approval');
    element.querySelector<HTMLButtonElement>('button[data-action="send-request"]')?.click();

    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Mast' });
    expect(dialogRef.close).toHaveBeenCalledWith('Mast');
  });

  it('D12 leaves the help link out at startup, when KIP has no pages yet', async () => {
    expect((await open(true)).querySelector('button[data-action="help"]')).toBeNull();
  });
});

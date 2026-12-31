import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalConfigService, type TDeviceSettings } from '../../../../../core/config/local-config.service';
import { AuthenticationService } from '../../../../../core/session/authentication.service';
import { DeviceAccessService } from '../../../../../core/session/device-access.service';
import { SessionScopeService } from '../../../../../core/session/session-scope.service';
import { ToastService } from '../../../../../core/ui/toast.service';
import { ThisDeviceSettingsComponent } from './this-device.component';

describe('ThisDeviceSettingsComponent', () => {
  const canWrite = signal(true);
  const isDeviceSession = signal(false);
  const requestedDeviceName = signal<string | null>(null);
  const auth = { canWrite, isDeviceSession, requestedDeviceName, deviceAccessPending: computed(() => requestedDeviceName() !== null) };
  /** Renames as `DeviceAccessService` does without device access: at once. */
  const rename = vi.fn((name: string) => { if (!isDeviceSession()) device.setDevice({ deviceName: name }); });
  const signInIfNeeded = vi.fn().mockResolvedValue(undefined);
  let fixture: ComponentFixture<ThisDeviceSettingsComponent>;
  /** This device's own settings, as `LocalConfigService` keeps them. */
  let device: ReturnType<typeof fakeDevice>;
  const element = () => fixture.nativeElement as HTMLElement;
  const nameField = () => element().querySelector('input[matInput]') as HTMLInputElement;
  const remoteControl = () => element().querySelector('mat-slide-toggle button[role="switch"]') as HTMLButtonElement;
  const error = () => element().querySelector('mat-error');
  const type = (name: string) => {
    nameField().value = name;
    nameField().dispatchEvent(new Event('input'));
  };

  function fakeDevice(initial: Partial<TDeviceSettings>) {
    const deviceName = signal(initial.deviceName ?? '');
    const remoteControl = signal(initial.remoteControl ?? false);
    return {
      deviceName,
      remoteControl,
      canReset: signal(true),
      reset: vi.fn(() => true),
      setDevice: vi.fn((changes: Partial<TDeviceSettings>) => {
        if (changes.deviceName !== undefined) deviceName.set(changes.deviceName);
        if (changes.remoteControl !== undefined) remoteControl.set(changes.remoteControl);
      })
    };
  }

  async function open(initial: Partial<TDeviceSettings> = {}) {
    device = fakeDevice(initial);
    TestBed.configureTestingModule({
      providers: [
        { provide: LocalConfigService, useValue: device },
        { provide: AuthenticationService, useValue: auth },
        { provide: DeviceAccessService, useValue: { rename } },
        { provide: SessionScopeService, useValue: { signInIfNeeded } },
        { provide: ToastService, useValue: { completed: vi.fn() } }
      ]
    });
    fixture = TestBed.createComponent(ThisDeviceSettingsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    canWrite.set(true);
    isDeviceSession.set(false);
    requestedDeviceName.set(null);
    rename.mockClear();
  });

  it('shows the name of this device first, then Remote Control, then the reset of its connection', async () => {
    await open({ deviceName: 'Mast' });

    const items = [...element().querySelectorAll('settings-item')];
    expect(nameField().value).toBe('Mast');
    expect(items[0].querySelector('mat-form-field')).not.toBeNull();
    expect(items[1].querySelector('mat-slide-toggle')?.textContent).toContain('Enable Remote Control');
    expect(items[2].querySelector('[data-action="reset-connection"]')).not.toBeNull();
  });

  describe('while the user types', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves the name once the user stops typing, not at each key', async () => {
      await open({ deviceName: 'Mast' });

      type('He');
      await vi.advanceTimersByTimeAsync(200);
      type('Helm');
      await vi.advanceTimersByTimeAsync(200);
      expect(device.setDevice).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(500);
      expect(device.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm' });
    });

    it('turned on without a name, says it needs one, and clears its error once a name is typed', async () => {
      await open({ deviceName: '' });

      remoteControl().click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(error()?.textContent).toContain('This field is required.');
      expect(device.setDevice).not.toHaveBeenCalled();

      type('Mast');
      await vi.advanceTimersByTimeAsync(500);
      fixture.detectChanges();

      expect(error()).toBeNull();
      expect(device.setDevice.mock.calls).toEqual([[{ deviceName: 'Mast' }], [{ remoteControl: true }]]);
    });
  });

  it('keeps the name typed when the page closes before the field is left', async () => {
    await open({ deviceName: 'Mast' });
    type('Helm');

    fixture.destroy();

    expect(device.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm' });
  });

  it('keeps the name when Remote Control is turned off', async () => {
    await open({ deviceName: 'Mast', remoteControl: true });

    remoteControl().click();
    await fixture.whenStable();

    expect(device.setDevice).toHaveBeenCalledExactlyOnceWith({ remoteControl: false });
  });

  it('D20 needs the name on a device with device access, even with Remote Control off', async () => {
    isDeviceSession.set(true);
    await open({ deviceName: '' });
    fixture.detectChanges();

    expect(error()?.textContent).toContain('This field is required.');
  });

  it('D20 takes a name of spaces only for no name where the name is needed', async () => {
    await open({ deviceName: 'Mast', remoteControl: true });

    type('   ');
    fixture.destroy();

    expect(device.setDevice).not.toHaveBeenCalled();
  });

  it('D20 turns Remote Control off on a device without a name', async () => {
    isDeviceSession.set(true);
    await open({ deviceName: '', remoteControl: true });

    remoteControl().click();
    await fixture.whenStable();

    expect(device.setDevice).toHaveBeenCalledExactlyOnceWith({ remoteControl: false });
  });

  it('U-A6 renames a device with device access once the user leaves the field, not while typing', async () => {
    isDeviceSession.set(true);
    await open({ deviceName: 'Mast' });

    type('Helm');
    await fixture.whenStable();
    expect(rename).not.toHaveBeenCalled();

    nameField().dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(rename).toHaveBeenCalledExactlyOnceWith('Helm');
    expect(device.setDevice).not.toHaveBeenCalled();
  });

  it('U-A6 takes the new name of a device on Enter', async () => {
    isDeviceSession.set(true);
    await open({ deviceName: 'Mast' });
    nameField().focus();

    type('Helm');
    nameField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();

    expect(rename).toHaveBeenCalledExactlyOnceWith('Helm');
  });

  it('U-A4 U-A6 shows the name a request waits with, and keeps it from changing meanwhile', async () => {
    isDeviceSession.set(true);
    await open({ deviceName: 'Mast' });

    requestedDeviceName.set('Helm');
    await fixture.whenStable();

    expect(nameField().value).toBe('Helm');
    expect(nameField().disabled).toBe(true);
    expect(rename).not.toHaveBeenCalled();
  });

  it('D16 greys Remote Control for a session that may not change data, and says why', async () => {
    canWrite.set(false);
    await open({ deviceName: 'Mast' });
    fixture.detectChanges();

    expect(remoteControl().disabled).toBe(true);
    expect(element().querySelector('settings-warning')?.textContent).toContain('Read/Write');
  });

  it('L-C4 resets the connection settings, then asks to sign in again when this device needs it', async () => {
    await open();

    element().querySelector<HTMLButtonElement>('[data-action="reset-connection"]')!.click();

    expect(device.reset).toHaveBeenCalledOnce();
    expect(signInIfNeeded).toHaveBeenCalledOnce();
  });

  it('keeps the connection settings of a device with device access, and says why', async () => {
    await open();
    device.canReset.set(false);
    fixture.detectChanges();

    expect(element().querySelector<HTMLButtonElement>('[data-action="reset-connection"]')!.disabled).toBe(true);
    expect(element().textContent).toContain('Remove device access in Sign-in');
  });
});

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../../../core/config/config.service';
import { AuthenticationService } from '../../../../../core/session/authentication.service';
import { fakeConfigService, type IFakeConfigService } from '../../../../../../test-helpers/config.test-helper';
import { ThisDeviceSettingsComponent } from './this-device.component';

describe('ThisDeviceSettingsComponent', () => {
  const canWrite = signal(true);
  let fixture: ComponentFixture<ThisDeviceSettingsComponent>;
  let config: IFakeConfigService;
  const element = () => fixture.nativeElement as HTMLElement;
  const nameField = () => element().querySelector('input[matInput]') as HTMLInputElement;
  const remoteControl = () => element().querySelector('mat-slide-toggle button[role="switch"]') as HTMLButtonElement;
  const error = () => element().querySelector('mat-error');
  const type = (name: string) => {
    nameField().value = name;
    nameField().dispatchEvent(new Event('input'));
  };

  async function open(initial = {}) {
    config = fakeConfigService(initial);
    TestBed.configureTestingModule({
      providers: [{ provide: ConfigService, useValue: config }, { provide: AuthenticationService, useValue: { canWrite } }]
    });
    fixture = TestBed.createComponent(ThisDeviceSettingsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => canWrite.set(true));

  it('shows the name of this device first, then Remote Control', async () => {
    await open({ instanceName: 'Mast' });

    expect(nameField().value).toBe('Mast');
    expect(element().querySelector('settings-item:first-child mat-form-field')).not.toBeNull();
    expect(element().querySelector('settings-item:last-child mat-slide-toggle')?.textContent).toContain('Enable Remote Control');
  });

  describe('while the user types', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('saves the name once the user stops typing, not at each key', async () => {
      await open({ instanceName: 'Mast' });

      type('He');
      await vi.advanceTimersByTimeAsync(200);
      type('Helm');
      await vi.advanceTimersByTimeAsync(200);
      expect(config.setSettings).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(500);
      expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ instanceName: 'Helm' });
    });

    it('turned on without a name, says it needs one, and clears its error once a name is typed', async () => {
      await open({ instanceName: '' });

      remoteControl().click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(error()?.textContent).toContain('This field is required.');
      expect(config.setSettings).not.toHaveBeenCalled();

      type('Mast');
      await vi.advanceTimersByTimeAsync(500);
      fixture.detectChanges();

      expect(error()).toBeNull();
      expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ instanceName: 'Mast', isRemoteControl: true });
    });
  });

  it('keeps the name typed when the page closes before the field is left', async () => {
    await open({ instanceName: 'Mast' });
    type('Helm');

    fixture.destroy();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ instanceName: 'Helm' });
  });

  it('keeps the name when Remote Control is turned off', async () => {
    await open({ instanceName: 'Mast', isRemoteControl: true });

    remoteControl().click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ isRemoteControl: false });
  });

  it('D16 greys Remote Control for a session that may not change data, and says why', async () => {
    canWrite.set(false);
    await open({ instanceName: 'Mast' });
    fixture.detectChanges();

    expect(remoteControl().disabled).toBe(true);
    expect(element().querySelector('settings-warning')?.textContent).toContain('Read/Write');
  });
});

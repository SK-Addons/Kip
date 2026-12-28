import { Component, computed, inject } from '@angular/core';
import { applyWhen, debounce, disabled, FormField, validate } from '@angular/forms/signals';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatButton } from '@angular/material/button';
import { SessionScopeService } from '../../../../../core/session/session-scope.service';
import { ToastService } from '../../../../../core/ui/toast.service';
import { deviceNameRules } from '../../../../../core/config/device-name-rules';
import { liveForm } from '../../../../../core/config/live-form';
import { LocalConfigService } from '../../../../../core/config/local-config.service';
import { AuthenticationService } from '../../../../../core/session/authentication.service';
import { DeviceAccessService } from '../../../../../core/session/device-access.service';
import { InvalidErrorStateMatcher } from '../../../../../widget-kit/options/invalid-error-state-matcher';
import { SettingsSectionComponent } from '../../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../../shared/settings-item/settings-item.component';
import { SettingsWarningComponent } from '../../../../shared/settings-warning/settings-warning.component';

/** How long the user stops typing before the name is taken. */
const NAME_PAUSE_MS = 500;

/**
 * Options › Connection › This device: its name, and whether other KIP devices may view and control it (Remote
 * Control), both this device's own, kept in its browser (D20). The name is needed on a device with device access and
 * by Remote Control: empty there, the field says so at once, and Remote Control is not saved until it is given. The
 * name is saved once the user stops typing, or leaves the page. A device with device access takes it when the user
 * leaves the field or presses Enter, through a new device access request (U-A6); the field shows a name waiting for
 * approval, and cannot be changed meanwhile.
 */
@Component({
  selector: 'this-device-settings',
  templateUrl: './this-device.component.html',
  styleUrl: './this-device.component.scss',
  imports: [
    FormField,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    MatSlideToggle,
    MatButton,
    SettingsSectionComponent,
    SettingsItemComponent,
    SettingsWarningComponent
  ],
  providers: [{ provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher }]
})
export class ThisDeviceSettingsComponent {
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly deviceAccess = inject(DeviceAccessService);
  private readonly sessionScope = inject(SessionScopeService);
  private readonly toast = inject(ToastService);
  /** A device with device access keeps its connection settings: its token is tied to them. */
  protected readonly canResetConnection = this.localConfig.canReset;
  /** Remote control publishes this device on the server: it needs Read/Write. */
  protected readonly canWrite = this.auth.canWrite;
  protected readonly form = liveForm(
    computed(() => ({
      deviceName: this.auth.requestedDeviceName() ?? this.localConfig.deviceName(),
      remoteControl: this.localConfig.remoteControl()
    })),
    ({ deviceName, ...others }) => {
      // The name first: Remote Control turned on with it publishes this device under it.
      if (deviceName !== undefined) void this.deviceAccess.rename(deviceName);
      if (Object.keys(others).length) this.localConfig.setDevice(others);
    },
    path => {
      deviceNameRules(path.deviceName, ({ valueOf }) => valueOf(path.remoteControl) || this.auth.isDeviceSession());
      // Remote Control turned on waits for the name; turned off, it is saved even without one.
      validate(path.remoteControl, ({ value, valueOf }) =>
        value() && !valueOf(path.deviceName).trim() ? { kind: 'needsName', message: 'Give this device a name first.' } : undefined);
      // Other devices list this one by its name: it changes once the user stops typing, not at each key. Its error
      // follows as soon. A device asks before it sends a new request: only once the user leaves the field.
      applyWhen(path, () => !this.auth.isDeviceSession(), device => debounce(device.deviceName, NAME_PAUSE_MS));
      applyWhen(path, () => this.auth.isDeviceSession(), device => debounce(device.deviceName, 'blur'));
      // The name of a request that waits cannot change: the server keeps the first (U-A4, U-A6).
      disabled(path.deviceName, { when: () => this.auth.deviceAccessPending() });
      disabled(path.remoteControl, { when: () => !this.canWrite() });
    }
  );

  /** Resets this device's connection settings; a user then signs in again, as at a start (L-C4). */
  protected resetConnection(): void {
    if (!this.localConfig.reset()) return;
    this.toast.show('Connection settings reset.', 3000, true, 'confirmation');
    void this.sessionScope.signInIfNeeded();
  }
}

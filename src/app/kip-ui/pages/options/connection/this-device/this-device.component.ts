import { Component, computed, inject } from '@angular/core';
import { debounce, disabled, FormField, required } from '@angular/forms/signals';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ConfigService } from '../../../../../core/config/config.service';
import { liveForm } from '../../../../../core/config/live-form';
import { AuthenticationService } from '../../../../../core/session/authentication.service';
import { InvalidErrorStateMatcher } from '../../../../../widget-kit/options/invalid-error-state-matcher';
import { SettingsSectionComponent } from '../../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../../shared/settings-item/settings-item.component';
import { SettingsWarningComponent } from '../../shared/settings-warning/settings-warning.component';

/** How long the user stops typing before the name is taken. */
const NAME_PAUSE_MS = 500;

interface IThisDeviceForm {
  instanceName: string;
  isRemoteControl: boolean;
}

/**
 * Options › Connection › This device: its name, and whether other KIP devices may view and control it (Remote
 * Control). Remote Control needs the name: turned on without one, the field says so at once and nothing is saved
 * until it is given. The name is saved once the user stops typing, or leaves the page.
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
    SettingsSectionComponent,
    SettingsItemComponent,
    SettingsWarningComponent
  ],
  providers: [{ provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher }]
})
export class ThisDeviceSettingsComponent {
  private readonly config = inject(ConfigService);
  /** Remote control publishes this device on the server: it needs Read/Write. */
  protected readonly canWrite = inject(AuthenticationService).canWrite;
  protected readonly form = liveForm<IThisDeviceForm>(
    computed(() => ({
      instanceName: this.config.settings.instanceName(),
      isRemoteControl: this.config.settings.isRemoteControl()
    })),
    changes => this.config.setSettings(changes),
    path => {
      required(path.instanceName, { when: ({ valueOf }) => valueOf(path.isRemoteControl), message: 'This field is required.' });
      // Other devices list this one by its name: it changes once the user stops typing, not at each key. Its error
      // follows as soon.
      debounce(path.instanceName, NAME_PAUSE_MS);
      disabled(path.isRemoteControl, { when: () => !this.canWrite() });
    }
  );
}

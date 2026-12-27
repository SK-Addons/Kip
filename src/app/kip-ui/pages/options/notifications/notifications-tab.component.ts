import { Component, computed, inject } from '@angular/core';
import { disabled, FormField } from '@angular/forms/signals';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ConfigService } from '../../../../core/config/config.service';
import { liveForm } from '../../../../core/config/live-form';
import type { INotificationConfig } from '../../../../core/interfaces/app-settings.interfaces';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';
import { SettingsDependentComponent } from '../shared/settings-dependent/settings-dependent.component';

/** The notification settings as the user sees them: what shows, and what plays, said in the positive. */
interface INotificationsForm {
  showNotifications: boolean;
  showNormal: boolean;
  showNominal: boolean;
  playSounds: boolean;
  systemSounds: boolean;
  alert: boolean;
  warn: boolean;
  alarm: boolean;
  emergency: boolean;
}

/** The form's values of a notification configuration. */
function formOf(config: INotificationConfig): INotificationsForm {
  return {
    showNotifications: !config.disableNotifications,
    showNormal: config.devices.showNormalState,
    showNominal: config.devices.showNominalState,
    playSounds: !config.sound.disableSound,
    systemSounds: !config.sound.muteApp,
    alert: !config.sound.muteAlert,
    warn: !config.sound.muteWarn,
    alarm: !config.sound.muteAlarm,
    emergency: !config.sound.muteEmergency
  };
}

/** The notification configuration with the form's changes, in a new object. */
function withChanges(config: INotificationConfig, changes: Partial<INotificationsForm>): INotificationConfig {
  const values = { ...formOf(config), ...changes };
  return {
    ...config,
    disableNotifications: !values.showNotifications,
    devices: { ...config.devices, showNormalState: values.showNormal, showNominalState: values.showNominal },
    sound: {
      ...config.sound,
      disableSound: !values.playSounds,
      muteApp: !values.systemSounds,
      muteAlert: !values.alert,
      muteWarn: !values.warn,
      muteAlarm: !values.alarm,
      muteEmergency: !values.emergency
    }
  };
}

/**
 * Options › Notifications & Sounds: which notifications KIP shows, and which sounds it plays. Each change applies and
 * is saved at once. With notifications off, nothing shows and no notification plays; with sounds off, nothing plays.
 */
@Component({
  selector: 'notifications-tab',
  templateUrl: './notifications-tab.component.html',
  styleUrl: './notifications-tab.component.scss',
  imports: [FormField, MatSlideToggle, SettingsSectionComponent, SettingsItemComponent, SettingsDependentComponent]
})
export class NotificationsTabComponent {
  private readonly config = inject(ConfigService);
  private readonly notificationConfig = this.config.settings.notificationConfig;

  protected readonly form = liveForm<INotificationsForm>(
    computed(() => formOf(this.notificationConfig())),
    changes => this.config.setSettings({ notificationConfig: withChanges(this.notificationConfig(), changes) }),
    path => {
      disabled(path.showNormal, { when: ({ valueOf }) => !valueOf(path.showNotifications) });
      disabled(path.showNominal, { when: ({ valueOf }) => !valueOf(path.showNotifications) });
      disabled(path.systemSounds, { when: ({ valueOf }) => !valueOf(path.playSounds) });
      // A notification's sound needs both: notifications that show, and sounds that play.
      for (const level of [path.alert, path.warn, path.alarm, path.emergency]) {
        disabled(level, { when: ({ valueOf }) => !valueOf(path.showNotifications) || !valueOf(path.playSounds) });
      }
    }
  );
}

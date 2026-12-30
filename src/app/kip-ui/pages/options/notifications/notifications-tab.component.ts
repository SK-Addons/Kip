import { Component, computed, inject } from '@angular/core';
import { disabled, FormField } from '@angular/forms/signals';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ConfigService } from '../../../../core/config/config.service';
import { liveForm } from '../../../../core/config/live-form';
import type { INotificationConfig } from '../../../../core/interfaces/app-settings.interfaces';
import { SettingsSectionComponent } from '../shared/settings-section/settings-section.component';
import { SettingsItemComponent } from '../shared/settings-item/settings-item.component';
import { SettingsDependentComponent } from '../shared/settings-dependent/settings-dependent.component';

/** The settings as the user sees them, in one list: everything is on, and each switch turns something off. */
type TNotificationsForm = Omit<INotificationConfig, 'sound'> & INotificationConfig['sound'];

/** The form's values of a notification configuration. */
function formOf({ disableEmergencies, disableNotifications, sound }: INotificationConfig): TNotificationsForm {
  return { disableEmergencies, disableNotifications, ...sound };
}

/** The notification configuration with the form's changes, in a new object. */
function withChanges(config: INotificationConfig, changes: Partial<TNotificationsForm>): INotificationConfig {
  const { disableEmergencies, disableNotifications, ...mutes } = { ...formOf(config), ...changes };
  return { ...config, disableEmergencies, disableNotifications, sound: { ...config.sound, ...mutes } };
}

/**
 * Options › Alerts & Sounds: the emergencies, the notifications and the sounds of KIP itself, one section each. A
 * section turns off its own messages and sounds, and never acts on another one: disabling the notifications leaves the
 * emergencies on. Each change applies and is saved at once.
 */
@Component({
  selector: 'notifications-tab',
  templateUrl: './notifications-tab.component.html',
  imports: [FormField, MatSlideToggle, SettingsSectionComponent, SettingsItemComponent, SettingsDependentComponent]
})
export class NotificationsTabComponent {
  private readonly config = inject(ConfigService);
  private readonly notificationConfig = this.config.settings.notificationConfig;

  protected readonly form = liveForm<TNotificationsForm>(
    computed(() => formOf(this.notificationConfig())),
    changes => this.config.setSettings({ notificationConfig: withChanges(this.notificationConfig(), changes) }),
    path => {
      disabled(path.muteEmergency, { when: ({ valueOf }) => valueOf(path.disableEmergencies) });
      for (const level of [path.muteAlert, path.muteWarn, path.muteAlarm]) {
        disabled(level, { when: ({ valueOf }) => valueOf(path.disableNotifications) });
      }
    }
  );
}

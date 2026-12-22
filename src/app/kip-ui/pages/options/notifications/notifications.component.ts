import { Component, viewChild, inject, computed, effect } from '@angular/core';
import { INotificationConfig } from '../../../../core/interfaces/app-settings.interfaces';
import { ConfigService } from '../../../../core/config/config.service';
import { MatExpansionModule, MatExpansionPanel } from '@angular/material/expansion';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FormsModule } from '@angular/forms';

/**
 * Settings › Notifications. Each change applies and is saved at once. Notifications off greys their panels; all
 * sounds off greys Audio.
 */
@Component({
    selector: 'settings-notifications',
    templateUrl: './notifications.component.html',
    styleUrls: ['./notifications.component.scss'],
    imports: [
        FormsModule,
        MatSlideToggleModule,
        MatExpansionModule,
    ],
})
export class SettingsNotificationsComponent {
  private readonly config = inject(ConfigService);
  readonly statePanel = viewChild<MatExpansionPanel>('statePanel');
  readonly soundPanel = viewChild<MatExpansionPanel>('soundPanel');
  protected readonly notificationConfig = this.config.settings.notificationConfig;
  /** States filter notifications: nothing to filter while they are off. */
  protected readonly statesDisabled = computed(() => this.notificationConfig().disableNotifications);
  /** Audio mutes notification sounds: nothing to mute while notifications or all sounds are off. */
  protected readonly audioDisabled = computed(() => this.statesDisabled() || this.notificationConfig().sound.disableSound);

  constructor() {
    // A Material panel disabled while open stays open: close it, its controls no longer apply.
    effect(() => { if (this.statesDisabled()) this.statePanel()?.close(); });
    effect(() => { if (this.audioDisabled()) this.soundPanel()?.close(); });
  }

  /**
   * Changes sound settings, and saves them.
   *
   * @param changes The sound settings to change.
   */
  protected setSound(changes: Partial<INotificationConfig['sound']>): void {
    const current = this.notificationConfig();
    this.save({ ...current, sound: { ...current.sound, ...changes } });
  }

  /**
   * Changes which states show, and saves it.
   *
   * @param changes The state filters to change.
   */
  protected setDevices(changes: Partial<INotificationConfig['devices']>): void {
    const current = this.notificationConfig();
    this.save({ ...current, devices: { ...current.devices, ...changes } });
  }

  /** Turns notifications off or on. */
  protected setNotificationsDisabled(disabled: boolean): void {
    this.save({ ...this.notificationConfig(), disableNotifications: disabled });
  }

  private save(notificationConfig: INotificationConfig): void {
    this.config.setSettings({ notificationConfig });
  }
}

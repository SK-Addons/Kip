import { Component, viewChild, inject, Signal } from '@angular/core';
import { INotificationConfig } from '../../../../core/interfaces/app-settings.interfaces';
import { ConfigService } from '../../../../core/config/config.service';
import { MatExpansionModule, MatExpansionPanel } from '@angular/material/expansion';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FormsModule } from '@angular/forms';
import { BreakpointObserver, Breakpoints, BreakpointState } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';

/**
 * Settings › Notifications. Each change applies and is saved at once.
 */
@Component({
    selector: 'settings-notifications',
    templateUrl: './notifications.component.html',
    styleUrls: ['./notifications.component.scss'],
    imports: [
        FormsModule,
        MatCheckbox,
        MatSlideToggleModule,
        MatExpansionModule,
    ],
})
export class SettingsNotificationsComponent {
  private readonly config = inject(ConfigService);
  private readonly _responsive = inject(BreakpointObserver);
  protected isPhonePortrait: Signal<BreakpointState> = toSignal(this._responsive.observe(Breakpoints.HandsetPortrait), { initialValue: { matches: false, breakpoints: {} } });
  readonly statePanel = viewChild<MatExpansionPanel>('statePanel');
  readonly soundPanel = viewChild<MatExpansionPanel>('soundPanel');
  protected readonly notificationConfig = this.config.settings.notificationConfig;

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

  /** Turns notifications off or on; off closes their panels. */
  protected setNotificationsDisabled(disabled: boolean): void {
    this.save({ ...this.notificationConfig(), disableNotifications: disabled });
    if (disabled) {
      this.statePanel()?.close();
      this.soundPanel()?.close();
    }
  }

  private save(notificationConfig: INotificationConfig): void {
    this.config.setSettings({ notificationConfig });
  }
}

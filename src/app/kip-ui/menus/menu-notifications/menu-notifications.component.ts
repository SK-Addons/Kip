import { DatePipe, SlicePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { NotificationsService, SNOOZE_MINUTES } from '../../../core/notifications/notifications.service';
import { ConfigService } from '../../../core/config/config.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { INotification } from '../../../core/notifications/notifications.service';
import { NotificationsApiClientService, notificationActions } from '../../../core/notifications/notifications-api-client.service';
import { ToastService } from '../../../core/ui/toast.service';
import type { ISkHttpResult } from '../../../core/interfaces/signalk-http.interfaces';

@Component({
  selector: 'menu-notifications',
  templateUrl: './menu-notifications.component.html',
  styleUrls: ['./menu-notifications.component.scss'],
  imports: [MatButtonModule, MatBadgeModule, MatIconModule, SlicePipe, DatePipe],
})
export class MenuNotificationsComponent {
  private readonly _notificationsService = inject(NotificationsService);
  private readonly _notificationsApi = inject(NotificationsApiClientService);
  private readonly _toast = inject(ToastService);
  /** The actions each notification allows, from the `status` the server sends with it. */
  protected readonly actions = notificationActions;
  /** The server refuses the actions of a session that cannot write. */
  protected readonly canWrite = inject(AuthenticationService).canWrite;
  protected readonly notificationConfig = inject(ConfigService).settings.notificationConfig;

  protected readonly menuNotifications = this._notificationsService.shown;
  /** Material icon shown on each notification card, by state; other states show 'info'. */
  protected readonly stateIcons: Record<string, string> = {
    alert: 'report',
    warn: 'warning',
    alarm: 'error',
    emergency: 'emergency_home'
  };
  protected readonly alarmSound = this._notificationsService.alarmSound;
  /** What is left of a Snooze, as minutes and seconds: "4:12". */
  protected readonly snoozeLeft = computed(() => {
    const left = this._notificationsService.snoozeLeft();
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  });
  protected readonly snoozeMinutes = SNOOZE_MINUTES;

  /** The format of a card's time: the date too, when it is not today's. */
  protected timeFormat(time: string): 'shortTime' | 'short' {
    return new Date(time).toDateString() === new Date().toDateString() ? 'shortTime' : 'short';
  }

  /** Cuts the alarm sounds that way, or brings them back when they are. */
  protected toggleSound(cut: 'off' | 'snooze'): void {
    this._notificationsService.setAlarmSound(this.alarmSound() === cut ? 'on' : cut);
  }

  protected silence(item: INotification): void {
    this.run('Silence', item, id => this._notificationsApi.silence(id));
  }

  protected acknowledge(item: INotification): void {
    this.run('Acknowledge', item, id => this._notificationsApi.acknowledge(id));
  }

  protected clear(item: INotification): void {
    this.run('Clear', item, id => this._notificationsApi.clear(id));
  }

  /** Sends one action by the notification's id; the new state comes back on the WebSocket. */
  private async run(label: string, item: INotification, action: (id: string) => Promise<ISkHttpResult<unknown>>): Promise<void> {
    const id = item.value.id;
    if (!id) return;
    const result = await action(id);
    if (!result.ok) {
      this._toast.show(`${label} failed: ${result.error.message}`, 5000, true, 'problem');
    }
  }
}

import { DatePipe, SlicePipe } from '@angular/common';
import { Component, inject, Signal } from '@angular/core';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { Methods, States } from '../../../core/interfaces/signalk-interfaces';
import { INotificationConfig } from '../../../core/interfaces/app-settings.interfaces';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, combineLatest } from 'rxjs';
import isEqual from 'lodash-es/isEqual';
import { INotification } from '../../../core/notifications/notifications.service';
import { NotificationsApiClientService, notificationActions } from '../../../core/notifications/notifications-api-client.service';
import { ToastService } from '../../../core/ui/toast.service';
import type { ISkHttpResult } from '../../../core/interfaces/signalk-http.interfaces';

@Component({
  selector: 'menu-notifications',
  templateUrl: './menu-notifications.component.html',
  styleUrls: ['./menu-notifications.component.scss'],
  imports: [MatButtonModule, MatBadgeModule, MatTooltipModule, MatIconModule, SlicePipe, DatePipe],
})
export class MenuNotificationsComponent {
  private readonly _notificationsService = inject(NotificationsService);
  private readonly _notificationsApi = inject(NotificationsApiClientService);
  private readonly _toast = inject(ToastService);
  /** The actions each notification allows, from the `status` the server sends with it. */
  protected readonly actions = notificationActions;
  private readonly _notifications$ = this._notificationsService.observeNotifications();
  protected readonly notificationConfig = toSignal<INotificationConfig>(
    this._notificationsService.observeNotificationConfiguration(),
    { requireSync: true }
  );

  /**
   * menuNotifications is driven by both the notifications stream and the
   * notification configuration. Use combineLatest so changes to config
   * immediately reflect in the derived list.
   */
  protected readonly menuNotifications: Signal<INotification[]> = toSignal(
    combineLatest([this._notifications$, this._notificationsService.observeNotificationConfiguration()]).pipe(
      map(([notifications, cfg]) => {
        const statesToFilter: States[] = [];
        if (!cfg.devices.showNormalState) statesToFilter.push(States.Normal);
        if (!cfg.devices.showNominalState) statesToFilter.push(States.Nominal);

        return notifications
          .filter(item => item.value && item.value.state && !statesToFilter.includes(item.value.state as States))
          .filter(item => {
            const method = item.value?.method;
            if (!method?.length) return false;
            return method.includes(Methods.Visual) || method.includes(Methods.Sound);
          });
      })
    ),
    { requireSync: true, equal: isEqual }
  ) as Signal<INotification[]>;
  /** Material icon shown on each notification card, by state; other states show 'info'. */
  protected readonly stateIcons: Record<string, string> = {
    alert: 'report',
    warn: 'warning',
    alarm: 'error',
    emergency: 'emergency_home'
  };
  protected isMuted = false;

  protected mutePlayer(state: boolean): void {
    this.isMuted = state;
    this._notificationsService.mutePlayer(state);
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
    const id = item.value?.id;
    if (!id) return;
    const result = await action(id);
    if (!result.ok) {
      this._toast.show(`${label} failed: ${result.error.message}`, 5000, true, 'problem');
    }
  }
}

import { SlicePipe } from '@angular/common';
import { Component, inject, Signal } from '@angular/core';
import { NotificationsService } from '../../../core/services/notifications.service';
import { Methods, States } from '../../../core/interfaces/signalk-interfaces';
import { INotificationConfig } from '../../../core/interfaces/app-settings.interfaces';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, combineLatest } from 'rxjs';
import isEqual from 'lodash-es/isEqual';
import { INotification } from '../../../core/services/notifications.service';

@Component({
  selector: 'menu-notifications',
  templateUrl: './menu-notifications.component.html',
  styleUrls: ['./menu-notifications.component.scss'],
  imports: [MatButtonModule, MatBadgeModule, MatTooltipModule, MatIconModule, SlicePipe],
})
export class MenuNotificationsComponent {
  private readonly _notificationsService = inject(NotificationsService);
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

  protected silence(path: string): void {
    this._notificationsService.setSkMethod(path, [Methods.Visual]);
  }

  protected clear(path: string): void {
    this._notificationsService.setSkState(path, States.Normal);
  }
}

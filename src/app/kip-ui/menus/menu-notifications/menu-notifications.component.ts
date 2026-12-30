import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { ConfigService } from '../../../core/config/config.service';
import { NotificationsService, SNOOZE_MINUTES } from '../../../core/notifications/notifications.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { NotificationListComponent } from './notification-list/notification-list.component';
import type { TNotificationSort } from './notification-order';

/** The choices of the sort, in the order of their buttons. */
const SORTS: readonly { value: TNotificationSort; icon: string; text: string; label: string }[] = [
  { value: 'severity', icon: 'warning', text: 'Severity', label: 'Sort by severity' },
  { value: 'oldest', icon: 'schedule', text: 'Oldest', label: 'Sort by oldest first' },
  { value: 'group', icon: 'category', text: 'Group', label: 'Sort by group' }
];

/**
 * The notifications panel (`core/notifications/notifications-scenarios.md`): the sort, the cards, and the keys of the sound
 * of this device. It lives as long as the session, and so remembers the sort and the width; its cards and keys are there only while it is shown.
 *
 * @example <menu-notifications [shown]="notificationsShown()" />
 */
@Component({
  selector: 'menu-notifications',
  templateUrl: './menu-notifications.component.html',
  styleUrl: './menu-notifications.component.scss',
  imports: [MatButton, MatIconButton, MatButtonToggle, MatButtonToggleGroup, MatIcon, NotificationListComponent]
})
export class MenuNotificationsComponent {
  /** The side bar is on screen. */
  public readonly shown = input(false);

  private readonly notifications = inject(NotificationsService);
  protected readonly sidebars = inject(SidebarsService);
  private readonly settings = inject(ConfigService).settings.notificationConfig;
  /** Only the emergencies can show: they have no sort. */
  protected readonly onlyEmergencies = computed(() => this.settings().disableNotifications);
  protected readonly disabled = this.sidebars.notificationsDisabled;
  protected readonly emergencyMuted = this.notifications.emergencyMuted;

  protected readonly sorts = SORTS;
  protected readonly sort = signal<TNotificationSort>('severity');

  /** Wide, the panel has large cards. */
  public readonly wide = signal(false);

  protected readonly alarmSound = this.notifications.alarmSound;
  /** What is left of a Snooze, as minutes and seconds: "4:12". */
  protected readonly snoozeLeft = computed(() => {
    const left = this.notifications.snoozeLeft();
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  });
  protected readonly snoozeMinutes = SNOOZE_MINUTES;

  /** Cuts the alarm sounds that way, or brings them back when they are. */
  protected toggleSound(cut: 'off' | 'snooze'): void {
    this.notifications.setAlarmSound(this.alarmSound() === cut ? 'on' : cut);
  }
}

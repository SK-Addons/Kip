import { Component, computed, ElementRef, inject, viewChild } from '@angular/core';
import { MatBadge } from '@angular/material/badge';
import { MatFabButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { badgeView } from './badge-view';

/**
 * The floating button of the dashboards (NT-9): the most severe alert by its colour, how many there are, and whether the sound
 * is cut. It opens the notifications panel.
 */
@Component({
  selector: 'notification-badge',
  templateUrl: './notification-badge.component.html',
  styleUrl: './notification-badge.component.scss',
  imports: [MatBadge, MatFabButton, MatIcon]
})
export class NotificationBadgeComponent {
  private readonly button = viewChild.required('button', { read: ElementRef<HTMLButtonElement> });
  private readonly notifications = inject(NotificationsService);
  protected readonly sidebars = inject(SidebarsService);
  protected readonly view = computed(() => badgeView(this.notifications.counted(), this.notifications.alarmSound()));

  /** Gives the keyboard focus to the button, once it is on screen. */
  public focus(): void {
    this.button().nativeElement.focus();
  }
}

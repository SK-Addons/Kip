import { InputModalityDetector } from '@angular/cdk/a11y';
import { afterNextRender, Component, computed, inject, Injector, viewChild } from '@angular/core';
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
  private readonly button = viewChild.required(MatFabButton);
  private readonly input = inject(InputModalityDetector);
  private readonly injector = inject(Injector);
  private readonly notifications = inject(NotificationsService);
  protected readonly sidebars = inject(SidebarsService);
  protected readonly view = computed(() => badgeView(this.notifications.counted(), this.notifications.alarmSound(), this.notifications.emergencyMuted()));

  /** Gives the keyboard focus to the button, once it is on screen. It shows only to who uses a keyboard: an alarm appears alone. */
  public focus(): void {
    const origin = this.input.mostRecentModality === 'keyboard' ? 'keyboard' : 'program';
    // Material follows the focus of its button from its first render only.
    afterNextRender(() => this.button().focus(origin), { injector: this.injector });
  }
}

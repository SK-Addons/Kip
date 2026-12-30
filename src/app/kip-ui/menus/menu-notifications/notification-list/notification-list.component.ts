import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, Injector, input, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { isEqual } from 'lodash-es';
import { AisProcessingService } from '../../../../core/data/ais-processing.service';
import { vesselName } from '../../../../core/data/vessel-name';
import { NotificationActionsService } from '../../../../core/notifications/notification-actions.service';
import { isOwn, NotificationsService, type INotification } from '../../../../core/notifications/notifications.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { notificationButtons } from '../notification-actions/notification-buttons';
import { NotificationCardComponent } from '../notification-card/notification-card.component';
import { orderNotifications, type TNotificationSort } from '../notification-order';

/** How often the durations of the cards are written again. */
const CLOCK_MS = 10_000;

/**
 * The cards of the notifications panel, in order (NT-5): the emergencies, the notifications of our boat, then those of the
 * other vessels. It works only while it is there: the panel draws it when it is open.
 *
 * @example <notification-list [sort]="sort()" />
 */
@Component({
  selector: 'notification-list',
  templateUrl: './notification-list.component.html',
  styleUrl: './notification-list.component.scss',
  imports: [NgTemplateOutlet, MatButton, MatDivider, MatIcon, NotificationCardComponent]
})
export class NotificationListComponent {
  public readonly sort = input.required<TNotificationSort>();

  private readonly shown = inject(NotificationsService).shown;
  private readonly actions = inject(NotificationActionsService);
  private readonly injector = inject(Injector);
  protected readonly canWrite = inject(AuthenticationService).canWrite;

  /** The name of each other vessel that has a notification. The AIS data starts to be read with the first of them. */
  private readonly names = computed<Record<string, string>>(() => {
    const contexts = new Set(this.shown().filter(item => !isOwn(item)).map(({ context }) => context));
    if (!contexts.size) return {};
    const targets = untracked(() => this.injector.get(AisProcessingService)).targets();
    return Object.fromEntries([...contexts].map(context => [context, vesselName(context, targets)]));
  }, { equal: isEqual });

  protected readonly now = signal(Date.now());
  protected readonly empty = computed(() => this.shown().length === 0);
  protected readonly sections = computed(() => orderNotifications(this.shown(), this.sort(), context => this.names()[context]));
  /** What Silence all silences: our boat's only, as the server's own `silenceAll` acts on every vessel. */
  protected readonly toSilence = computed(() => this.shown().filter(item => notificationButtons(item).silence === 'ready'));

  constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
  }

  /** The name of the vessel of a notification; empty for ours. */
  protected vesselOf(item: INotification): string {
    return this.names()[item.context] ?? '';
  }

  protected silenceAll(): void {
    void this.actions.run('Silence all', 'silence', this.toSilence());
  }
}

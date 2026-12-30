import { inject, Service } from '@angular/core';
import { ToastService } from '../ui/toast.service';
import { NotificationsApiClientService } from './notifications-api-client.service';
import type { INotification } from './notifications.service';

/** An action of the Signal K Notifications API, named as its client does. */
export type TNotificationAction = 'silence' | 'acknowledge' | 'clear';

/** Sends what the user does with a notification to Signal K. The new state comes back on the WebSocket. */
@Service()
export class NotificationActionsService {
  private readonly api = inject(NotificationsApiClientService);
  private readonly toast = inject(ToastService);

  /**
   * Sends an action, one request per notification. A refusal says why in a toast.
   *
   * @param label The action, as the user reads it in the toast.
   * @param action What to do.
   * @param items The notifications; one that Signal K does not manage, without an id, is left out.
   * @example actions.run('Stop alarm', 'acknowledge', [notification]);
   */
  public async run(label: string, action: TNotificationAction, items: readonly INotification[]): Promise<void> {
    const ids = items.map(({ value }) => value.id).filter(id => id !== undefined);
    const results = await Promise.all(ids.map(id => this.api[action](id)));
    const refused = results.find(result => !result.ok);
    if (refused) this.toast.show(`${label} failed: ${refused.error.message}`, 5000, true, 'problem');
  }
}

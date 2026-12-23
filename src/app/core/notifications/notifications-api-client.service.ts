import { inject, Service } from '@angular/core';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { ISignalKNotification } from '../interfaces/signalk-interfaces';
import { SignalKV2ApiService } from '../signalk/signalk-v2-api.service';

const NOTIFICATIONS = 'notifications';

/**
 * Client for the actions of the Signal K v2 Notifications API (`/signalk/v2/api/notifications/:id/...`).
 *
 * Notifications are received on the WebSocket; only actions go through HTTP, by the notification's
 * `value.id`. The server allows each action per `value.status` (`canSilence`, `canAcknowledge`,
 * `canClear`). Every method returns the normalized result and never throws.
 *
 * @example
 *   const result = await notificationsApi.silence(notification.value.id);
 *   if (!result.ok) toast.show(result.error.message);
 */
@Service()
export class NotificationsApiClientService {
  private readonly v2 = inject(SignalKV2ApiService);

  /** Stops the alarm's sound; it stays visible. Refused in `emergency`. */
  public silence(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(notification(id, 'silence'));
  }

  /** Acknowledges the alarm: no more sound or display, except an `emergency`, which stays visible. */
  public acknowledge(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(notification(id, 'acknowledge'));
  }

  /** Returns the alarm to `normal`. Allowed only for alarms raised through the Notifications API (`canClear`). */
  public clear(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.delete(notification(id));
  }
}

function notification(id: string, action?: string): string {
  const base = `${NOTIFICATIONS}/${encodeURIComponent(id)}`;
  return action ? `${base}/${action}` : base;
}

/** Which actions the server allows on a notification now. */
export interface INotificationActions {
  silence: boolean;
  acknowledge: boolean;
  clear: boolean;
}

/**
 * Reads the actions a notification allows from its `status`. A notification without `id` (server older
 * than 2.21.1, or its notification management turned off) allows none.
 *
 * @param notification The notification value.
 * @returns The allowed actions.
 * @example notificationActions(value).silence // true when it can still be silenced
 */
export function notificationActions(notification: ISignalKNotification | undefined): INotificationActions {
  const status = notification?.id ? notification.status : undefined;
  if (!status) {
    return { silence: false, acknowledge: false, clear: false };
  }
  return {
    silence: status.canSilence && !status.silenced && !status.acknowledged,
    acknowledge: status.canAcknowledge && !status.acknowledged,
    clear: status.canClear
  };
}

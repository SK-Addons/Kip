import { notificationActions } from '../../../../core/notifications/notifications-api-client.service';
import { isAcknowledged, isEmergency, isOwn, levelOf, type INotification } from '../../../../core/notifications/notifications.service';

/** A button of a card: not there, to press, refused by Signal K, or done already. */
export type TNotificationButton = 'none' | 'ready' | 'refused' | 'done';

export interface INotificationButtons {
  clear: TNotificationButton;
  silence: TNotificationButton;
  acknowledge: TNotificationButton;
}

/**
 * Which buttons a card has (NT-6). Each has one condition, the same for an emergency and a notification.
 *
 * @param item The notification.
 * @returns The state of each button. A notification that Signal K does not manage has none.
 * @example notificationButtons(item).silence === 'ready'
 */
export function notificationButtons(item: INotification): INotificationButtons {
  const { value } = item;
  const { status } = value;
  if (!value.id || !status) return { clear: 'none', silence: 'none', acknowledge: 'none' };
  const allowed = notificationActions(value);
  const acknowledged = isAcknowledged(item);
  const canSound = isOwn(item) && !isEmergency(item) && levelOf(value) > 0 && !acknowledged;
  return {
    clear: allowed.clear ? 'ready' : 'none',
    silence: !canSound || !(status.silenced || value.method.includes('sound')) ? 'none'
      : status.silenced ? 'done' : allowed.silence ? 'ready' : 'refused',
    acknowledge: acknowledged ? 'done' : allowed.acknowledge ? 'ready' : 'none'
  };
}

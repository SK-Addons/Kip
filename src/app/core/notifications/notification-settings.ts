import type { INotificationConfig } from '../interfaces/app-settings.interfaces';
import { States, type TState } from '../interfaces/signalk-interfaces';

/** The setting that mutes each level. Normal and nominal are no alerts: they never sound. */
const MUTES: Partial<Record<TState, keyof INotificationConfig['sound']>> = {
  [States.Alert]: 'muteAlert',
  [States.Warn]: 'muteWarn',
  [States.Alarm]: 'muteAlarm',
  [States.Emergency]: 'muteEmergency'
};

/**
 * Whether the settings disable a level: the emergencies have their own setting, and that of the notifications never acts on
 * them.
 *
 * @example isDisabled(config, item.value.state)
 */
export function isDisabled({ disableEmergencies, disableNotifications }: INotificationConfig, state: TState): boolean {
  return state === States.Emergency ? disableEmergencies : disableNotifications;
}

/**
 * Whether a level makes no sound: the settings mute it, or it is no alert.
 *
 * @example isMuted(config, States.Emergency)
 */
export function isMuted({ sound }: INotificationConfig, state: TState): boolean {
  const mute = MUTES[state];
  return !mute || !!sound[mute];
}

/**
 * Whether an alarm can sound at all: one level at least is neither disabled nor muted.
 *
 * @example const muteAlarms = !canAlarm(config);
 */
export function canAlarm(config: INotificationConfig): boolean {
  return (Object.keys(MUTES) as TState[]).some(state => !isDisabled(config, state) && !isMuted(config, state));
}

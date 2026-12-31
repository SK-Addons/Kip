import { isAcknowledged, levelOf, type INotification, type TAlarmSound } from '../../../core/notifications/notifications.service';

/** What the floating button shows (NT-9). */
export interface IBadgeView {
  /** The most severe level; null when there is no alert, as with normal and nominal, which do not show today. */
  level: 'alert' | 'warn' | 'alarm' | 'emergency' | null;
  /** All those of that level are acknowledged. */
  acknowledged: boolean;
  icon: string;
  /** The sound is cut, and the icon says something else: the button shows this one too. */
  soundIcon: string;
  count: string;
  /** What the screen readers say. */
  label: string;
}

/** The most the count can write. */
const MOST = 99;
const SOUND: Record<TAlarmSound, { icon: string; label: string }> = {
  on: { icon: 'notifications', label: '' },
  off: { icon: 'notifications_off', label: 'Sound off' },
  snooze: { icon: 'notifications_paused', label: 'Snooze' }
};
/** The emergencies are muted in the settings: the user may have forgotten it. */
const EMERGENCIES_MUTED = { icon: 'notifications_off', label: 'Emergency sounds are muted' };

/**
 * What the floating button shows: the most severe alert, and how many there are. An acknowledgement never lowers the level.
 *
 * @param counted The notifications that count: our boat's, and the emergencies of the others.
 * @param sound Whether the alarm sounds play on this device.
 * @param emergenciesMuted The settings mute the emergencies: the button says so on an emergency only.
 * @example badgeView(notifications.counted(), notifications.alarmSound(), notifications.emergencyMuted())
 */
export function badgeView(counted: readonly INotification[], sound: TAlarmSound, emergenciesMuted: boolean): IBadgeView {
  const highest = Math.max(0, ...counted.map(({ value }) => levelOf(value)));
  const ofLevel = counted.filter(({ value }) => levelOf(value) === highest);
  // Normal and nominal only count when nothing else is active.
  const total = highest ? counted.filter(({ value }) => levelOf(value) > 0).length : counted.length;
  const level = highest ? ofLevel[0].value.state as IBadgeView['level'] : null;
  const acknowledged = highest > 0 && ofLevel.every(isAcknowledged);
  const urgent = level === 'emergency';
  const cut = urgent && emergenciesMuted && sound !== 'off' ? EMERGENCIES_MUTED : SOUND[sound];
  return {
    level,
    acknowledged,
    icon: urgent ? 'emergency_home' : cut.icon,
    soundIcon: urgent && cut.label ? cut.icon : '',
    count: total > MOST ? `${MOST}+` : String(total),
    label: ['Open the notifications', `${total} active${level ? `, highest level ${level}${acknowledged ? ', acknowledged' : ''}` : ''}`, cut.label].filter(Boolean).join('. ')
  };
}

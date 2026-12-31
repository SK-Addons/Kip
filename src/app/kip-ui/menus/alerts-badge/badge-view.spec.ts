import { describe, expect, it } from 'vitest';
import type { TState } from '../../../core/interfaces/signalk-interfaces';
import { fakeNotification, NOTIFICATION_STATUS } from '../../../../test-helpers/notification.test-helper';
import { badgeView } from './badge-view';

describe('badgeView (NT-9)', () => {
  const view = (counted: Parameters<typeof badgeView>[0], sound: Parameters<typeof badgeView>[1] = 'on', emergenciesMuted = false) => badgeView(counted, sound, emergenciesMuted);
  const at = (state: TState, acknowledged = false) => fakeNotification({ path: `notifications.${state}`, value: { state, status: { ...NOTIFICATION_STATUS, acknowledged } } });

  it('shows the most severe level, and how many alerts there are', () => {
    expect(view([at('alert'), at('alarm'), at('warn'), at('normal')])).toEqual({
      level: 'alarm', acknowledged: false, icon: 'notifications', soundIcon: '', count: '3', label: 'Open the notifications. 3 active, highest level alarm'
    });
    expect(view(Array.from({ length: 120 }, () => at('warn'))).count).toBe('99+');
  });

  it('keeps an acknowledged emergency above an alarm that waits', () => {
    expect(view([at('emergency', true), at('alarm')])).toMatchObject({ level: 'emergency', acknowledged: true, label: 'Open the notifications. 2 active, highest level emergency, acknowledged' });
  });

  it('waits as long as one of its level is not acknowledged', () => {
    expect(view([at('alarm', true), at('alarm')]).acknowledged).toBe(false);
  });

  it('is neutral with normal and nominal notifications only', () => {
    expect(view([at('normal'), at('nominal')])).toMatchObject({ level: null, acknowledged: false, count: '2', label: 'Open the notifications. 2 active' });
  });

  it('says that the sound is cut (NT-7), beside the icon of an emergency', () => {
    expect(view([at('alarm')], 'off')).toMatchObject({ icon: 'notifications_off', soundIcon: '', label: expect.stringMatching(/\. Sound off$/) });
    expect(view([at('alarm')], 'snooze')).toMatchObject({ icon: 'notifications_paused', soundIcon: '' });
    expect(view([at('emergency')], 'snooze')).toMatchObject({ icon: 'emergency_home', soundIcon: 'notifications_paused', label: expect.stringMatching(/\. Snooze$/) });
  });

  it('says that the settings mute the emergencies, on an emergency only (NT-7)', () => {
    const muted = { icon: 'emergency_home', soundIcon: 'notifications_off', label: expect.stringMatching(/\. Emergency sounds are muted$/) };
    expect(view([at('emergency'), at('alarm')], 'on', true)).toMatchObject(muted);
    expect(view([at('emergency')], 'snooze', true)).toMatchObject(muted);
    expect(view([at('emergency')], 'off', true).label).toMatch(/\. Sound off$/);
    expect(view([at('alarm')], 'on', true)).toMatchObject({ icon: 'notifications', soundIcon: '', label: expect.stringMatching(/alarm$/) });
  });
});

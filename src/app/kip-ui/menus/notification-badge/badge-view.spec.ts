import { describe, expect, it } from 'vitest';
import type { TState } from '../../../core/interfaces/signalk-interfaces';
import { fakeNotification, NOTIFICATION_STATUS } from '../../../../test-helpers/notification.test-helper';
import { badgeView } from './badge-view';

describe('badgeView (NT-9)', () => {
  const at = (state: TState, acknowledged = false) => fakeNotification({ path: `notifications.${state}`, value: { state, status: { ...NOTIFICATION_STATUS, acknowledged } } });

  it('shows the most severe level, and how many alerts there are', () => {
    expect(badgeView([at('alert'), at('alarm'), at('warn'), at('normal')], 'on')).toEqual({
      level: 'alarm', acknowledged: false, icon: 'notifications', soundIcon: '', count: '3', label: 'Open the notifications. 3 active, highest level alarm'
    });
    expect(badgeView(Array.from({ length: 120 }, () => at('warn')), 'on').count).toBe('99+');
  });

  it('keeps an acknowledged emergency above an alarm that waits', () => {
    expect(badgeView([at('emergency', true), at('alarm')], 'on')).toMatchObject({ level: 'emergency', acknowledged: true, label: 'Open the notifications. 2 active, highest level emergency, acknowledged' });
  });

  it('waits as long as one of its level is not acknowledged', () => {
    expect(badgeView([at('alarm', true), at('alarm')], 'on').acknowledged).toBe(false);
  });

  it('is neutral with normal and nominal notifications only', () => {
    expect(badgeView([at('normal'), at('nominal')], 'on')).toMatchObject({ level: null, acknowledged: false, count: '2', label: 'Open the notifications. 2 active' });
  });

  it('says that the sound is cut (NT-7), beside the icon of an emergency', () => {
    expect(badgeView([at('alarm')], 'off')).toMatchObject({ icon: 'notifications_off', soundIcon: '', label: expect.stringMatching(/\. Sound off$/) });
    expect(badgeView([at('alarm')], 'snooze')).toMatchObject({ icon: 'notifications_paused', soundIcon: '' });
    expect(badgeView([at('emergency')], 'snooze')).toMatchObject({ icon: 'emergency_home', soundIcon: 'notifications_paused', label: expect.stringMatching(/\. Snooze$/) });
  });
});

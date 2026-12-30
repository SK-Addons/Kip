import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NotificationOverlayService } from '../../../core/notifications/notification-overlay.service';
import { NotificationsService, type INotification, type TAlarmSound } from '../../../core/notifications/notifications.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { fakeNotification } from '../../../../test-helpers/notification.test-helper';
import { NotificationBadgeComponent } from './notification-badge.component';

describe('NotificationBadgeComponent (NT-9)', () => {
  let fixture: ComponentFixture<NotificationBadgeComponent>;
  const counted = signal<INotification[]>([]);
  const alarmSound = signal<TAlarmSound>('on');
  const button = (): HTMLButtonElement => fixture.nativeElement.querySelector('button');

  beforeEach(() => {
    counted.set([fakeNotification()]);
    alarmSound.set('on');
    TestBed.overrideProvider(NotificationsService, { useValue: { counted, alarmSound, emergencyMuted: signal(false) } });
    fixture = TestBed.createComponent(NotificationBadgeComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  it('opens the notifications side bar', () => {
    button().click();
    expect(TestBed.inject(SidebarsService).notificationsOpen()).toBe(true);
  });

  it('shows the level, the count and the sound that is cut', () => {
    expect(fixture.nativeElement.querySelector('.level-alarm .mat-badge-content').textContent).toBe('1');
    expect(fixture.nativeElement.querySelector('.sound')).toBeNull();
    counted.set([fakeNotification({ value: { state: 'emergency' } }), fakeNotification({ path: 'notifications.depth' })]);
    alarmSound.set('off');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.level-emergency .mat-badge-content').textContent).toBe('2');
    expect(fixture.nativeElement.querySelector('.sound').textContent).toContain('notifications_off');
    expect(button().getAttribute('aria-label')).toBe('Open the notifications. 2 active, highest level emergency. Sound off');
  });

  it.each([['keydown', true], ['mousedown', false]])('takes the focus when it appears, and shows it after a %s: %s', (last, shows) => {
    fixture.destroy();
    document.dispatchEvent(last === 'keydown' ? new KeyboardEvent(last, { key: 'Escape' }) : new MouseEvent(last, { buttons: 1, detail: 1 }));
    const overlay = TestBed.inject(NotificationOverlayService);
    overlay.open();
    TestBed.tick();
    const shown = document.querySelector('.cdk-overlay-container button')!;
    expect(document.activeElement).toBe(shown);
    expect(shown.classList.contains('cdk-keyboard-focused')).toBe(shows);
    overlay.close();
  });
});

import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { ConfigService } from '../config/config.service';
import { fakeConfigService, IFakeConfigService } from '../../../test-helpers/config.test-helper';
import { beforeEach, describe, expect, it } from 'vitest';
import { DashboardService } from '../dashboard/dashboard.service';
import { SidebarsService } from './sidebars.service';
import { DragStateService } from '../dashboard/drag-state.service';

describe('SidebarsService', () => {
  const isEditMode = signal(false);
  const isDashboardPage = signal(true);
  const isDragging = signal(false);
  let phonePortrait: BehaviorSubject<BreakpointState>;
  let config: IFakeConfigService;
  const setNotificationsDisabled = (disableNotifications: boolean) =>
    config.setSettings({ notificationConfig: { ...config.settings.notificationConfig(), disableNotifications } });
  let service: SidebarsService;
  const open = () => ({ actions: service.actionsOpen(), notifications: service.notificationsOpen() });

  beforeEach(() => {
    isEditMode.set(false);
    isDashboardPage.set(true);
    isDragging.set(false);
    phonePortrait = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
    config = fakeConfigService();
    setNotificationsDisabled(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: DashboardService, useValue: { isEditMode, isDashboardPage } },
        { provide: DragStateService, useValue: { isDragging } },
        { provide: BreakpointObserver, useValue: { observe: () => phonePortrait } },
        { provide: ConfigService, useValue: config }
      ]
    });
    service = TestBed.inject(SidebarsService);
  });

  it('opens a bar, then closes it', () => {
    service.toggleActions();
    expect(open()).toEqual({ actions: true, notifications: false });

    service.toggleActions();
    expect(open()).toEqual({ actions: false, notifications: false });
  });

  it('closes the other bar', () => {
    service.toggleActions();
    service.toggleNotifications();
    expect(open()).toEqual({ actions: false, notifications: true });

    service.toggleActions();
    expect(open()).toEqual({ actions: true, notifications: false });
  });

  it('keeps an open bar open on a phone held upright', () => {
    phonePortrait.next({ matches: true, breakpoints: {} });

    service.toggleNotifications();
    service.toggleNotifications();

    expect(open()).toEqual({ actions: false, notifications: true });
  });

  it('only closes the notifications with a swipe to the left on a phone held upright', () => {
    phonePortrait.next({ matches: true, breakpoints: {} });
    service.toggleNotifications();

    service.swipeLeft();
    expect(open()).toEqual({ actions: false, notifications: false });
    service.swipeLeft();
    expect(open()).toEqual({ actions: true, notifications: false });
  });

  it('opens the actions in place of the notifications with a swipe to the left elsewhere', () => {
    service.toggleNotifications();
    service.swipeLeft();
    expect(open()).toEqual({ actions: true, notifications: false });
  });

  it('changes nothing in edit mode, nor during a drag', () => {
    isEditMode.set(true);
    service.toggleActions();
    isEditMode.set(false);
    isDragging.set(true);
    service.toggleNotifications();

    expect(open()).toEqual({ actions: false, notifications: false });
  });

  it('does not open the notifications while they are disabled in the settings', () => {
    setNotificationsDisabled(true);
    service.toggleActions();
    service.toggleNotifications();

    expect(open()).toEqual({ actions: true, notifications: false });

    setNotificationsDisabled(false);
    service.toggleNotifications();

    expect(open()).toEqual({ actions: false, notifications: true });
  });

  it('closes both bars', () => {
    service.toggleNotifications();

    service.close();

    expect(open()).toEqual({ actions: false, notifications: false });
  });

  it('takes swipes on a dashboard', () => {
    expect(service.swipesEnabled()).toBe(true);
  });

  it('takes swipes on another page only while a bar is open', () => {
    isDashboardPage.set(false);
    expect(service.swipesEnabled()).toBe(false);

    service.toggleActions();
    expect(service.swipesEnabled()).toBe(true);

    service.close();
    expect(service.swipesEnabled()).toBe(false);
  });
});

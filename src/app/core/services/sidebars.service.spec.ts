import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { SettingsService } from './settings.service';
import { beforeEach, describe, expect, it } from 'vitest';
import { DashboardService } from './dashboard.service';
import { SidebarsService } from './sidebars.service';
import { DragStateService } from './drag-state.service';

describe('SidebarsService', () => {
  const isEditMode = signal(false);
  const isDashboardPage = signal(true);
  const isDragging = signal(false);
  let phonePortrait: BehaviorSubject<BreakpointState>;
  let notificationConfig: BehaviorSubject<{ disableNotifications: boolean }>;
  let service: SidebarsService;
  const open = () => ({ actions: service.actionsOpen(), notifications: service.notificationsOpen() });

  beforeEach(() => {
    isEditMode.set(false);
    isDashboardPage.set(true);
    isDragging.set(false);
    phonePortrait = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
    notificationConfig = new BehaviorSubject<{ disableNotifications: boolean }>({ disableNotifications: false });
    TestBed.configureTestingModule({
      providers: [
        { provide: DashboardService, useValue: { isEditMode, isDashboardPage } },
        { provide: DragStateService, useValue: { isDragging } },
        { provide: BreakpointObserver, useValue: { observe: () => phonePortrait } },
        {
          provide: SettingsService,
          useValue: {
            getNotificationServiceConfigAsO: () => notificationConfig,
            getNotificationConfig: () => notificationConfig.getValue()
          }
        }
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

  it('changes nothing in edit mode, nor during a drag', () => {
    isEditMode.set(true);
    service.toggleActions();
    isEditMode.set(false);
    isDragging.set(true);
    service.toggleNotifications();

    expect(open()).toEqual({ actions: false, notifications: false });
  });

  it('does not open the notifications while they are disabled in the settings', () => {
    notificationConfig.next({ disableNotifications: true });
    service.toggleActions();
    service.toggleNotifications();

    expect(open()).toEqual({ actions: true, notifications: false });

    notificationConfig.next({ disableNotifications: false });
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

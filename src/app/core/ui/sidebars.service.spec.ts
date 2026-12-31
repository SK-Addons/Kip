import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { ConfigService } from '../config/config.service';
import { changeNotificationConfig, fakeConfigService, IFakeConfigService } from '../../../test-helpers/config.test-helper';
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
  let service: SidebarsService;
  const open = () => ({ actions: service.actionsOpen(), alerts: service.alertsOpen() });

  beforeEach(() => {
    isEditMode.set(false);
    isDashboardPage.set(true);
    isDragging.set(false);
    phonePortrait = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
    config = fakeConfigService();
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
    expect(open()).toEqual({ actions: true, alerts: false });

    service.toggleActions();
    expect(open()).toEqual({ actions: false, alerts: false });
  });

  it('closes the other bar', () => {
    service.toggleActions();
    service.toggleAlerts();
    expect(open()).toEqual({ actions: false, alerts: true });

    service.toggleActions();
    expect(open()).toEqual({ actions: true, alerts: false });
  });

  it('keeps an open bar open on a phone held upright', () => {
    phonePortrait.next({ matches: true, breakpoints: {} });

    service.toggleAlerts();
    service.toggleAlerts();

    expect(open()).toEqual({ actions: false, alerts: true });
  });

  describe.each([{ device: 'a phone held upright', matches: true }, { device: 'any other screen', matches: false }])('swipes on $device', ({ matches }) => {
    beforeEach(() => phonePortrait.next({ matches, breakpoints: {} }));

    it('close the notifications, then open the actions, to the left', () => {
      service.swipeRight();
      expect(open()).toEqual({ actions: false, alerts: true });

      service.swipeLeft();
      expect(open()).toEqual({ actions: false, alerts: false });
      service.swipeLeft();
      expect(open()).toEqual({ actions: true, alerts: false });
    });

    it('close the actions, then open the notifications, to the right', () => {
      service.swipeLeft();
      expect(open()).toEqual({ actions: true, alerts: false });

      service.swipeRight();
      expect(open()).toEqual({ actions: false, alerts: false });
      service.swipeRight();
      expect(open()).toEqual({ actions: false, alerts: true });
    });
  });

  it('closes the actions with a swipe to the right while the notifications are disabled', () => {
    changeNotificationConfig(config, { disableNotifications: true, disableEmergencies: true });
    service.swipeLeft();
    service.swipeRight();
    expect(open()).toEqual({ actions: false, alerts: false });
  });

  it('changes nothing in edit mode, nor during a drag', () => {
    isEditMode.set(true);
    service.toggleActions();
    isEditMode.set(false);
    isDragging.set(true);
    service.toggleAlerts();

    expect(open()).toEqual({ actions: false, alerts: false });
  });

  it('does not open the notifications while they and the emergencies are disabled in the settings', () => {
    changeNotificationConfig(config, { disableNotifications: true, disableEmergencies: true });
    service.toggleActions();
    service.toggleAlerts();

    expect(open()).toEqual({ actions: true, alerts: false });

    changeNotificationConfig(config, { disableEmergencies: false });
    service.toggleAlerts();

    expect(open()).toEqual({ actions: false, alerts: true });
  });

  it('closes the notifications when they and the emergencies become disabled', () => {
    service.toggleAlerts();
    changeNotificationConfig(config, { disableNotifications: true });
    TestBed.tick();
    expect(open()).toEqual({ actions: false, alerts: true });

    changeNotificationConfig(config, { disableEmergencies: true });
    TestBed.tick();
    expect(open()).toEqual({ actions: false, alerts: false });
  });

  it('closes both bars', () => {
    service.toggleAlerts();

    service.close();

    expect(open()).toEqual({ actions: false, alerts: false });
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

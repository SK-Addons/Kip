import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of } from 'rxjs';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { SessionShellComponent } from './session-shell.component';
import { SidebarsService } from '../../../core/services/sidebars.service';
import { AppNetworkInitService } from '../../../core/services/app-initNetwork.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { ConfigService } from '../../../core/config/config.service';
import { DialogService } from '../../../core/services/dialog.service';
import { ConfigurationUpgradeService } from '../../../core/config-upgrade/configuration-upgrade.service';
import { AppLifecycleService } from '../../../core/services/app-lifecycle.service';
import { NotificationOverlayService } from '../../../core/services/notification-overlay.service';

describe('SessionShellComponent', () => {
  const appNetworkInitServiceStub = {
    bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
    bootstrapIssue$: new BehaviorSubject({ reason: 'none' }),
    completeFirstStart: vi.fn(),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SessionShellComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        provideRouter([{ path: 'settings', children: [] }]),
      ],
    }).compileComponents();
  });

  it('should create the shell', () => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('takes the alarm badge away when the session ends', () => {
    const close = vi.spyOn(TestBed.inject(NotificationOverlayService), 'close');
    const fixture = TestBed.createComponent(SessionShellComponent);
    fixture.detectChanges();
    close.mockClear();

    fixture.destroy();

    expect(close).toHaveBeenCalled();
  });

  /** Shows KIP at an address, and gives a swipe over the whole app. */
  const showAt = async (url: string) => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    const container: HTMLElement = fixture.nativeElement.querySelector('mat-sidenav-container');
    const send = (type: string, clientX: number) =>
      container.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: 'touch', clientX }));
    return (distance: number) => {
      fixture.detectChanges();
      send('pointerdown', 300);
      send('pointermove', 300 + distance);
      send('pointerup', 300 + distance);
    };
  };

  it('opens and closes a side bar with a swipe on a dashboard', async () => {
    const swipe = await showAt('/');
    const sidebars = TestBed.inject(SidebarsService);

    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(true);
    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(false);

    swipe(100);
    expect(sidebars.notificationsOpen()).toBe(true);
    swipe(100);
    expect(sidebars.notificationsOpen()).toBe(false);
  });

  it('opens no side bar with a swipe on another page, and closes one that is open', async () => {
    const swipe = await showAt('/settings');
    const sidebars = TestBed.inject(SidebarsService);

    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(false);

    sidebars.toggleActions();
    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(false);
  });

  it.each(['actions', 'notifications'])('opens the %s side bar with a shortcut, and closes it with Escape', name => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    fixture.detectChanges();
    const bar: HTMLElement = fixture.nativeElement.querySelector(`.sidenav-${name}`);
    const isOpen = () => bar.classList.contains('mat-drawer-opened');
    const press = (target: HTMLElement, init: KeyboardEventInit) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
      fixture.detectChanges();
    };

    press(document.body, { key: name === 'actions' ? 'ArrowLeft' : 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(isOpen()).toBe(true);

    press(bar, { key: 'Escape' });
    expect(isOpen()).toBe(false);
  });

  describe('first start', () => {
    let config: InstanceType<typeof ConfigService>;
    let openChoiceDialog: ReturnType<typeof vi.fn>;
    let lifecycle: AppLifecycleService;

    /** Shows the session of a user or device, and records what KIP does about its first start. */
    const startShell = (session: { user?: boolean; device?: boolean } = {}): void => {
      const auth = TestBed.inject(AuthenticationService);
      Object.defineProperty(auth, 'isDeviceSession', { value: signal(session.device === true) });
      config = TestBed.inject(ConfigService);
      lifecycle = TestBed.inject(AppLifecycleService);
      vi.spyOn(lifecycle, 'reloadApp').mockImplementation(() => undefined);
      vi.spyOn(config, 'resetConfiguration').mockResolvedValue(true);
      vi.spyOn(config, 'replaceDocument').mockResolvedValue(true);
      openChoiceDialog = vi.spyOn(TestBed.inject(DialogService), 'openChoiceDialog') as unknown as ReturnType<typeof vi.fn>;
      vi.spyOn(TestBed.inject(ConfigurationUpgradeService), 'runUpgrade').mockResolvedValue(undefined);
      TestBed.createComponent(SessionShellComponent).detectChanges();
    };
    /** The startup found no configuration on the server for this user or device. */
    const firstStart = async (olderConfig: boolean, browserDashboards: boolean, answer?: boolean): Promise<void> => {
      // A browser used without an account keeps its dashboards.
      if (browserDashboards) {
        localStorage.setItem('appConfig', JSON.stringify({ configVersion: 13 }));
        localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'kept', configuration: [] }]));
      }
      if (answer !== undefined) openChoiceDialog.mockReturnValue(of(answer));
      appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'missing-shared-config', legacyUpgradeAvailable: olderConfig } as never);
      TestBed.tick();
      await Promise.resolve();
    };

    beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
    afterEach(() => {
      appNetworkInitServiceStub.bootstrapIssue$.next({ reason: 'none' });
      localStorage.clear();
      vi.restoreAllMocks();
    });

  describe('first start on the server (C2, C6)', () => {
    it('upgrades an older KIP configuration when the user accepts', async () => {
      startShell({ user: true });
      await firstStart(true, false, true);
      expect(TestBed.inject(ConfigurationUpgradeService).runUpgrade).toHaveBeenCalled();
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });

    it('starts fresh when the user does not upgrade', async () => {
      startShell({ user: true });
      await firstStart(true, false, false);
      expect(TestBed.inject(ConfigurationUpgradeService).runUpgrade).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalled();
    });

    it.each(['user', 'device'] as const)('C2/C6 keeps the dashboards of this browser for a %s when asked', async kind => {
      startShell({ user: kind === 'user', device: kind === 'device' });
      await firstStart(false, true, true);
      expect(openChoiceDialog).toHaveBeenCalledWith(expect.objectContaining({ secondaryLabel: expect.any(String) }));
      expect(config.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [{ id: 'kept', configuration: [] }] }));
      expect(config.resetConfiguration).not.toHaveBeenCalled();
    });

    it('D7 starts fresh, from the template else blank, when the user does not keep them', async () => {
      startShell({ user: true });
      await firstStart(false, true, false);
      expect(config.replaceDocument).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalled();
    });

    it('goes on without restarting once the answer gave a configuration', async () => {
      startShell({ user: true });
      await firstStart(false, false);
      expect(appNetworkInitServiceStub.completeFirstStart).not.toHaveBeenCalled();

      config.load({ app: { configVersion: 13 } as never, theme: null, dashboards: [] });
      TestBed.tick();

      expect(appNetworkInitServiceStub.completeFirstStart).toHaveBeenCalled();
      expect(lifecycle.reloadApp).not.toHaveBeenCalled();
    });

    it('D7 asks nothing and starts fresh when there is nothing to keep', async () => {
      startShell({ user: true });
      await firstStart(false, false);
      expect(openChoiceDialog).not.toHaveBeenCalled();
      expect(config.resetConfiguration).toHaveBeenCalled();
    });
  });
  });
});

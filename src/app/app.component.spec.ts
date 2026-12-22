import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { signal } from '@angular/core';
import { activationPromptMessage, AppComponent } from './app.component';
import { SidebarsService } from './core/services/sidebars.service';
import { AppNetworkInitService } from './core/services/app-initNetwork.service';
import { provideRouter, Router } from '@angular/router';
import { ConnectionStateMachine } from './core/services/connection-state-machine.service';
import { SoundService } from './core/services/sound.service';
import { AuthenticationService } from './core/session/authentication.service';
import { LocalConfigService } from './core/config/local-config.service';
import { ConfigService } from './core/config/config.service';
import { AppLifecycleService } from './core/services/app-lifecycle.service';
import { ToastService } from './core/services/toast.service';
import { DialogService } from './core/services/dialog.service';
import { ConfigurationUpgradeService } from './core/config-upgrade/configuration-upgrade.service';

describe('AppComponent', () => {
  const appNetworkInitServiceStub = {
    bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
    bootstrapIssue$: new BehaviorSubject({ reason: 'none' }),
    completeFirstStart: vi.fn(),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        provideRouter([{ path: 'settings', children: [] }]),
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  /** Shows KIP at an address, and gives a swipe over the whole app. */
  const showAt = async (url: string) => {
    const fixture = TestBed.createComponent(AppComponent);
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
    const fixture = TestBed.createComponent(AppComponent);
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

  describe('connection chimes', () => {
    let machine: ConnectionStateMachine;
    let chime: ReturnType<typeof vi.spyOn>;

    const connect = () => {
      machine.startHTTPDiscovery();
      machine.onHTTPDiscoverySuccess();
      machine.onWebSocketConnected();
    };

    beforeEach(() => {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      machine = TestBed.inject(ConnectionStateMachine);
      machine.enableWebSocketMode();
      chime = vi.spyOn(TestBed.inject(SoundService), 'chime').mockImplementation(() => undefined);
      TestBed.createComponent(AppComponent).detectChanges();
    });

    afterEach(() => machine.shutdown()); // clears the retry timers

    it('chimes once when the connection drops, whatever the retries, and once when it is back', () => {
      connect();
      TestBed.tick();
      expect(chime).not.toHaveBeenCalled();

      machine.onWebSocketError('connection lost');
      TestBed.tick();
      machine.onWebSocketError('still down');
      TestBed.tick();
      expect(chime.mock.calls).toEqual([['disconnected']]);

      machine.onWebSocketConnected();
      TestBed.tick();
      expect(chime.mock.calls).toEqual([['disconnected'], ['connected']]);
    });

    it('stays silent when KIP shuts the connection down on purpose, and when it connects again', () => {
      connect();
      TestBed.tick();

      machine.shutdown('Configuration changed');
      TestBed.tick();
      connect();
      TestBed.tick();

      expect(chime).not.toHaveBeenCalled();
    });
  });

  describe('session', () => {
    let identityChanged: Subject<void>;
    let config: InstanceType<typeof ConfigService>;
    let lifecycle: AppLifecycleService;
    let localConfig: LocalConfigService;
    let show: ReturnType<typeof vi.fn>;
    let openChoiceDialog: ReturnType<typeof vi.fn>;

    /** Starts KIP with the session the server reports, and records what KIP does about it. */
    const startApp = (session: { user?: boolean; device?: boolean; accessEnded?: boolean } = {}): void => {
      const auth = TestBed.inject(AuthenticationService);
      identityChanged = new Subject<void>();
      Object.defineProperty(auth, 'identityChanged$', { value: identityChanged });
      Object.defineProperty(auth, 'isUserSession', { value: signal(session.user === true) });
      Object.defineProperty(auth, 'isDeviceSession', { value: signal(session.device === true) });
      vi.spyOn(auth, 'consumeDeviceAccessEnded').mockReturnValue(session.accessEnded === true);
      config = TestBed.inject(ConfigService);
      lifecycle = TestBed.inject(AppLifecycleService);
      localConfig = TestBed.inject(LocalConfigService);
      vi.spyOn(localConfig, 'setSignInExpected').mockImplementation(() => undefined);
      vi.spyOn(lifecycle, 'reloadApp').mockImplementation(() => undefined);
      vi.spyOn(config, 'resetConfiguration').mockResolvedValue(true);
      vi.spyOn(config, 'replaceDocument').mockResolvedValue(true);
      show = vi.spyOn(TestBed.inject(ToastService), 'show').mockImplementation(() => undefined as never) as unknown as ReturnType<typeof vi.fn>;
      openChoiceDialog = vi.spyOn(TestBed.inject(DialogService), 'openChoiceDialog') as unknown as ReturnType<typeof vi.fn>;
      vi.spyOn(TestBed.inject(ConfigurationUpgradeService), 'runUpgrade').mockResolvedValue(undefined);
      TestBed.createComponent(AppComponent).detectChanges();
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

    it('E4 restarts on the same page when a user signs in, and remembers that this device signs in', () => {
      startApp({ user: true });
      identityChanged.next();
      expect(localConfig.setSignInExpected).toHaveBeenCalledWith(true);
      expect(lifecycle.reloadApp).toHaveBeenCalledWith(true);
    });

    it('E4 restarts on the same page when the user signs out or the session ends', () => {
      startApp();
      identityChanged.next();
      expect(localConfig.setSignInExpected).not.toHaveBeenCalled();
      expect(lifecycle.reloadApp).toHaveBeenCalledWith(true);
    });

    it('E6/D5 tells the user, after the restart, that the device access ended', () => {
      startApp({ accessEnded: true });
      expect(show).toHaveBeenCalledWith(expect.any(String), 0, false, 'issue');
    });

    it('E6 says nothing when the device access did not end', () => {
      startApp();
      expect(show).not.toHaveBeenCalledWith(expect.any(String), 0, false, 'issue');
    });

    describe('first start on the server (C2, C6)', () => {
      it('upgrades an older KIP configuration when the user accepts', async () => {
        startApp({ user: true });
        await firstStart(true, false, true);
        expect(TestBed.inject(ConfigurationUpgradeService).runUpgrade).toHaveBeenCalled();
        expect(config.resetConfiguration).not.toHaveBeenCalled();
      });

      it('starts fresh when the user does not upgrade', async () => {
        startApp({ user: true });
        await firstStart(true, false, false);
        expect(TestBed.inject(ConfigurationUpgradeService).runUpgrade).not.toHaveBeenCalled();
        expect(config.resetConfiguration).toHaveBeenCalled();
      });

      it.each(['user', 'device'] as const)('C2/C6 keeps the dashboards of this browser for a %s when asked', async kind => {
        startApp({ user: kind === 'user', device: kind === 'device' });
        await firstStart(false, true, true);
        expect(openChoiceDialog).toHaveBeenCalledWith(expect.objectContaining({ secondaryLabel: expect.any(String) }));
        expect(config.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [{ id: 'kept', configuration: [] }] }));
        expect(config.resetConfiguration).not.toHaveBeenCalled();
      });

      it('D7 starts fresh, from the template else blank, when the user does not keep them', async () => {
        startApp({ user: true });
        await firstStart(false, true, false);
        expect(config.replaceDocument).not.toHaveBeenCalled();
        expect(config.resetConfiguration).toHaveBeenCalled();
      });

      it('goes on without restarting once the answer gave a configuration', async () => {
        startApp({ user: true });
        await firstStart(false, false);
        expect(appNetworkInitServiceStub.completeFirstStart).not.toHaveBeenCalled();

        config.load({ app: { configVersion: 13 } as never, theme: null, dashboards: [] });
        TestBed.tick();

        expect(appNetworkInitServiceStub.completeFirstStart).toHaveBeenCalled();
        expect(lifecycle.reloadApp).not.toHaveBeenCalled();
      });

      it('D7 asks nothing and starts fresh when there is nothing to keep', async () => {
        startApp({ user: true });
        await firstStart(false, false);
        expect(openChoiceDialog).not.toHaveBeenCalled();
        expect(config.resetConfiguration).toHaveBeenCalled();
      });
    });
  });
});

describe('activationPromptMessage', () => {
  it.each([
    [[], null],
    [['sound'], 'Your browser requires a tap or click to play sounds. Close this message to turn them on.'],
    [['screen'], 'Your browser requires a tap or click to keep the screen on. Close this message to turn it on.'],
    [['screen', 'sound'], 'Your browser requires a tap or click to play sounds and keep the screen on. Close this message to turn them on.'],
    [['sound', 'screen', 'sound'], 'Your browser requires a tap or click to play sounds and keep the screen on. Close this message to turn them on.']
  ] as const)('%j', (needs, expected) => {
    expect(activationPromptMessage(needs)).toBe(expected);
  });
});

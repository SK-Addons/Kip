import { Component, createEnvironmentInjector, EnvironmentInjector, inject, ProviderToken, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { loadDashboards } from '../../../test-helpers/config.test-helper';
import { fakeAuthSignals, sessionOf } from '../../../test-helpers/session.test-helper';
import { ConfigService } from '../config/config.service';
import { LocalConfigService } from '../config/local-config.service';
import type { ISession, TSessionKind } from '../interfaces/signalk-auth.interfaces';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { AuthenticationService } from './authentication.service';
import { AppComponent } from '../../app.component';
import { splitShellGuard } from '../dashboard/split-shell.guard';
import { AppNetworkInitService, TSignInOutcome } from './app-network-init.service';
import { ConnectionStateMachine } from '../signalk/connection-state-machine.service';
import { DataService } from '../data/data.service';
import { DialogService } from '../ui/dialog.service';
import { ScreenService } from '../platform/screen.service';
import { SignalKDeltaService } from '../signalk/signalk-delta.service';
import { SignInService } from './sign-in.service';
import { SESSION_PROVIDERS, SESSION_SERVICES } from './session-providers';
import { SessionScopeService } from './session-scope.service';
import { WIDGET_DEFINITIONS } from '../widget/widget-definition';

/** A page of KIP: it takes the services the session has. */
@Component({ selector: 'test-session-page', template: '' })
class TestPageComponent {
  static data: DataService | null = null;
  constructor() { TestPageComponent.data = inject(DataService); }
}

/** The content of a dialog. */
@Component({ selector: 'test-session-dialog', template: '' })
class TestDialogComponent {
  readonly data = inject(DataService);
}

describe('SessionScopeService', () => {
  /** The session's services asked for outside the session: always a mistake. */
  let askedOutside: string[];
  let scope: SessionScopeService;
  const started = vi.fn().mockResolvedValue('start');
  const startup = {
    startSession: started, startupStep: signal(''),
    needsSignIn: vi.fn(() => false), signIn: vi.fn(async (): Promise<TSignInOutcome> => 'done'), endSession: vi.fn()
  };

  const inSession = <T>(token: ProviderToken<T>): T => {
    const injector = scope.injector();
    if (!injector) throw new Error('No session');
    return injector.get(token);
  };

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    askedOutside = [];
    started.mockClear();
    TestPageComponent.data = null;
    TestBed.configureTestingModule({
      providers: [
        { provide: WIDGET_DEFINITIONS, useValue: [] },
        // The other specs find these services in the app's injector (src/test-providers.ts). Here, as in KIP, only the session has them.
        ...SESSION_SERVICES.map(service => ({
          provide: service,
          useFactory: () => {
            askedOutside.push(service.name);
            throw new Error(`${service.name} asked for outside the session`);
          }
        })),
        { provide: AppNetworkInitService, useValue: startup },
        provideRouter([{ path: 'options', component: TestPageComponent }, { path: '**', component: TestPageComponent, canMatch: [splitShellGuard] }])
      ]
    });
  });

  describe('the session', () => {
    beforeEach(() => { scope = TestBed.inject(SessionScopeService); });

    it('has no session before it starts', () => {
      expect(scope.injector()).toBeNull();
    });

    it('starts the session with the session\'s own configuration', async () => {
      expect(await scope.start()).toBe('done');

      expect(started).toHaveBeenCalledOnce();
      expect(askedOutside).toEqual([]);
    });

    it('gives a page, its guard and the side bars the services of the session, one of each', async () => {
      await scope.start();
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();

      await TestBed.inject(Router).navigateByUrl('/dashboard/0');
      fixture.detectChanges();

      expect(TestPageComponent.data).toBe(inSession(DataService));
      expect(askedOutside).toEqual([]);
      fixture.destroy();
    });

    it('gives the content of a dialog opened from the session the services of the session', async () => {
      await scope.start();

      const dialog = inSession(MatDialog).open(TestDialogComponent);

      expect(dialog.componentInstance.data).toBe(inSession(DataService));
      expect(TestBed.inject(MatDialog).openDialogs).toContain(dialog); // closed with the others, on a navigation
      dialog.close();
    });

    it('keeps the app\'s own dialogs, for the sign-in, out of the session', async () => {
      await scope.start();

      expect(TestBed.inject(DialogService)).not.toBe(inSession(DialogService));
      TestBed.inject(SignInService);
      TestBed.inject(ScreenService);
      expect(askedOutside).toEqual([]);
    });

    it('creates every service of the session, ends them all, and starts again on new ones', () => {
      const app = TestBed.inject(EnvironmentInjector);
      const machine = TestBed.inject(ConnectionStateMachine);
      const retry = vi.spyOn(machine, 'setWebSocketRetryCallback');
      const takeBack = vi.fn();
      machine.clearWebSocketRetryCallback = takeBack;

      const run = (): SignalKDeltaService => {
        const session = createEnvironmentInjector(SESSION_PROVIDERS, app);
        for (const service of SESSION_SERVICES) session.get<unknown>(service);
        TestBed.tick();
        const delta = session.get(SignalKDeltaService);
        session.destroy();
        TestBed.tick();
        return delta;
      };
      const first = run();
      const second = run();

      expect(second).not.toBe(first);
      expect(retry).toHaveBeenCalledTimes(2); // one live data service per session
      expect(takeBack.mock.calls).toEqual(retry.mock.calls);
      expect(askedOutside).toEqual([]);
    });
  });

  describe('when the identity changes (session-scenarios.md, §6)', () => {
    let router: Router;
    let auth: { session: WritableSignal<ISession>; deviceAccessRefused: Mock; cancelDeviceAccessRequest: Mock };
    const identityChanged = new Subject<void>();
    const signInExpected = signal(true);
    const reloadApp = vi.fn();

    /** Waits until a session shows that is not `previous`. */
    const replaced = (previous: EnvironmentInjector | null) =>
      vi.waitFor(() => { expect(scope.shown()).not.toBeNull(); expect(scope.shown()).not.toBe(previous); });
    /** Who the server says is signed in, from now on. */
    const become = (kind: TSessionKind, name: string | null = null) => {
      auth.session.set(sessionOf(kind, { name }));
      identityChanged.next();
    };
    /** Starts KIP for a user, at an address. */
    const startAt = async (url: string) => {
      await scope.start();
      const fixture = TestBed.createComponent(AppComponent);
      await router.navigateByUrl(url);
      fixture.detectChanges();
      return fixture;
    };

    beforeEach(() => {
      vi.clearAllMocks();
      startup.needsSignIn.mockReturnValue(false);
      startup.signIn.mockImplementation(async () => 'done');
      started.mockResolvedValue('start');
      signInExpected.set(true);
      const session = signal(sessionOf('user', { name: 'skipper' }));
      auth = { session, deviceAccessRefused: vi.fn(), cancelDeviceAccessRequest: vi.fn() };
      TestBed.overrideProvider(AuthenticationService, { useValue: {
        ...auth, ...fakeAuthSignals(session), identityChanged$: identityChanged, isAdmin: signal(false), canWrite: signal(false), isSecurityOff: signal(false),
        deviceTokenToSend: signal(null), consumeDeviceAccessEnded: () => false
      } });
      TestBed.overrideProvider(LocalConfigService, { useValue: {
        signInExpected, setLightTheme: vi.fn(), setSignInExpected: vi.fn((expected: boolean) => signInExpected.set(expected)),
        kipUUID: signal('display'), unsubscribeRemoteSources: signal(false), deviceName: signal(''), remoteControl: signal(false)
      } });
      TestBed.overrideProvider(AppLifecycleService, { useValue: { visible: signal(true), resumed$: new Subject(), reloadApp } });
      scope = TestBed.inject(SessionScopeService);
      router = TestBed.inject(Router);
    });

    it('L-B1 another user takes over: a new session, on the same page, without the sign-in screen', async () => {
      const fixture = await startAt('/options');
      const first = inSession(DataService);
      const previous = scope.shown();

      become('user', 'crew');
      await replaced(previous);
      fixture.detectChanges();

      expect(TestPageComponent.data).toBe(inSession(DataService));
      expect(TestPageComponent.data).not.toBe(first);
      expect(router.url).toBe('/options');
      expect(startup.signIn).not.toHaveBeenCalled();
      expect(reloadApp).not.toHaveBeenCalled();
      expect(auth.cancelDeviceAccessRequest).toHaveBeenCalled(); // nobody waits for its answer any more
      fixture.destroy();
    });

    it('L-D1 from a dashboard, opens the first one of the new user', async () => {
      const fixture = await startAt('/dashboard/0');
      loadDashboards([{ id: 'a', configuration: [] }, { id: 'b', configuration: [] }], inSession(ConfigService));
      await router.navigateByUrl('/dashboard/1');
      expect(router.url).toBe('/chartplotter/1'); // the Chartplotter is on by default

      const previous = scope.shown();
      become('user', 'crew');
      await replaced(previous);

      expect(router.url).toBe('/chartplotter/0');
      fixture.destroy();
    });

    it.each([
      ['L-C1 Sign out', false, undefined],
      ['L-C3 the session ended by itself', true, expect.stringContaining('ended')]
    ])('%s: nothing of the user behind the startup sign-in, then the first dashboard', async (_, expected, notice) => {
      const fixture = await startAt('/options');
      let answer: (outcome: TSignInOutcome) => void = () => undefined;
      startup.signIn.mockImplementation(() => new Promise(resolve => answer = resolve));
      signInExpected.set(expected);

      become('anonymous');
      await vi.waitFor(() => expect(startup.signIn).toHaveBeenCalled());
      fixture.detectChanges();

      expect(startup.signIn).toHaveBeenCalledExactlyOnceWith(notice, null);
      expect(scope.injector()).toBeNull();
      expect(fixture.nativeElement.querySelector('kip-session-shell')).toBeNull();
      expect(fixture.nativeElement.querySelector('kip-startup-screen')).not.toBeNull();
      expect(router.url).toBe('/dashboard/0');

      become('user', 'crew');
      answer('done');
      await replaced(null);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('kip-session-shell')).not.toBeNull();
      expect(router.url).toBe('/chartplotter/0');
      expect(started).toHaveBeenCalledTimes(2);
      fixture.destroy();
    });

    it('L-C3 closes the Switch user dialog left open over KIP, before the startup sign-in shows', async () => {
      const fixture = await startAt('/options');
      TestBed.inject(DialogService).openSignInDialog(false);
      expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1);
      let open = -1;
      startup.signIn.mockImplementation(async () => { open = TestBed.inject(MatDialog).openDialogs.length; return 'done'; });

      become('anonymous');
      await vi.waitFor(() => expect(startup.signIn).toHaveBeenCalled());

      expect(open).toBe(0);
      fixture.destroy();
    });

    it('C5 asks to sign in when the user who takes over is gone before their session starts', async () => {
      await scope.start();
      startup.signIn.mockImplementation(async () => { startup.needsSignIn.mockReturnValue(false); return 'done'; });

      become('user', 'crew');
      auth.session.set(sessionOf('signed-out')); // while the dialogs of the previous session close
      startup.needsSignIn.mockReturnValue(true);

      await vi.waitFor(() => expect(startup.signIn).toHaveBeenCalledOnce());
    });

    it('L-C4 goes back to the startup sign-in after a reset of the connection, only when a start would ask', async () => {
      auth.session.set(sessionOf('anonymous'));
      await scope.start();
      await scope.signInIfNeeded();
      expect(startup.signIn).not.toHaveBeenCalled();

      startup.needsSignIn.mockReturnValue(true);
      startup.signIn.mockImplementation(async () => { startup.needsSignIn.mockReturnValue(false); return 'done'; });
      await scope.signInIfNeeded();

      expect(startup.signIn).toHaveBeenCalledOnce();
      expect(scope.shown()).not.toBeNull();
    });

    it('ends on the last user when they change while a session starts', async () => {
      await scope.start();
      started.mockImplementationOnce(async () => {
        become('user', 'guest');
        return 'start';
      });
      signInExpected.set(false);

      const previous = scope.shown();
      become('user', 'crew');
      await replaced(previous);

      expect(started).toHaveBeenCalledTimes(3); // skipper, crew (dropped), guest
      expect(startup.endSession).toHaveBeenCalledTimes(2);
      expect(signInExpected()).toBe(true); // a user signed in: this display expects one from now on
      expect(scope.shown()).toBe(scope.injector());
      expect(scope.shown()).not.toBeNull();
    });

    it('E6 forgets a device the server refuses, then asks to sign in', async () => {
      auth.session.set(sessionOf('device', { name: 'display' }));
      started.mockResolvedValueOnce('refused');
      auth.deviceAccessRefused.mockImplementation(async () => auth.session.set(sessionOf('signed-out')));
      startup.signIn.mockImplementation(async () => { auth.session.set(sessionOf('user', { name: 'crew' })); return 'done'; });

      expect(await scope.start()).toBe('done');

      expect(auth.deviceAccessRefused).toHaveBeenCalledOnce();
      expect(startup.signIn).toHaveBeenCalledOnce();
    });

    it('E6 a refused device leaves its place to the user already signed in to this browser, without asking', async () => {
      auth.session.set(sessionOf('device', { name: 'display' }));
      started.mockResolvedValueOnce('refused');
      auth.deviceAccessRefused.mockImplementation(async () => auth.session.set(sessionOf('user', { name: 'skipper' })));

      await scope.start();

      expect(startup.signIn).not.toHaveBeenCalled();
      expect(started).toHaveBeenCalledTimes(2);
    });

    it('R4 goes back to the sign-in when the user does not start fresh, and takes no access away', async () => {
      started.mockResolvedValueOnce('canceled');
      startup.signIn.mockImplementation(async () => { auth.session.set(sessionOf('user', { name: 'crew' })); return 'done'; });

      await scope.start();

      expect(startup.signIn).toHaveBeenCalledExactlyOnceWith(undefined, 'user:skipper');
      expect(auth.deviceAccessRefused).not.toHaveBeenCalled();
      expect(scope.shown()).not.toBeNull();
    });

    it('shows nothing more once the page leaves for the SSO provider', async () => {
      startup.needsSignIn.mockReturnValue(true);
      startup.signIn.mockResolvedValue('leaving');

      expect(await scope.start()).toBe('leaving');

      expect(started).not.toHaveBeenCalled();
      expect(scope.shown()).toBeNull();
    });

    it('reloads KIP when the session cannot be replaced', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await scope.start();
      started.mockRejectedValueOnce(new Error('unexpected'));

      become('user', 'crew');

      await vi.waitFor(() => expect(reloadApp).toHaveBeenCalledOnce());
    });
  });
});

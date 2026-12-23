import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { signal } from '@angular/core';
import { activationPromptMessage, AppComponent } from './app.component';
import { AppNetworkInitService } from './core/services/app-initNetwork.service';
import { provideRouter } from '@angular/router';
import { ConnectionStateMachine } from './core/services/connection-state-machine.service';
import { SoundService } from './core/services/sound.service';
import { AuthenticationService } from './core/session/authentication.service';
import { LocalConfigService } from './core/config/local-config.service';
import { AppLifecycleService } from './core/services/app-lifecycle.service';
import { ToastService } from './core/services/toast.service';

describe('AppComponent', () => {
  const appNetworkInitServiceStub = {
    bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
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
    let lifecycle: AppLifecycleService;
    let localConfig: LocalConfigService;
    let show: ReturnType<typeof vi.fn>;

    /** Starts KIP with the session the server reports, and records what KIP does about it. */
    const startApp = (session: { user?: boolean; accessEnded?: boolean } = {}): void => {
      const auth = TestBed.inject(AuthenticationService);
      identityChanged = new Subject<void>();
      Object.defineProperty(auth, 'identityChanged$', { value: identityChanged });
      Object.defineProperty(auth, 'isUserSession', { value: signal(session.user === true) });
      vi.spyOn(auth, 'consumeDeviceAccessEnded').mockReturnValue(session.accessEnded === true);
      lifecycle = TestBed.inject(AppLifecycleService);
      localConfig = TestBed.inject(LocalConfigService);
      vi.spyOn(localConfig, 'setSignInExpected').mockImplementation(() => undefined);
      vi.spyOn(lifecycle, 'reloadApp').mockImplementation(() => undefined);
      show = vi.spyOn(TestBed.inject(ToastService), 'show').mockImplementation(() => undefined as never) as unknown as ReturnType<typeof vi.fn>;
      TestBed.createComponent(AppComponent).detectChanges();
    };

    beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
    afterEach(() => vi.restoreAllMocks());

    it('E4 restarts on the same page when a user signs in, and remembers that this device signs in', () => {
      startApp({ user: true });
      identityChanged.next();
      expect(localConfig.setSignInExpected).toHaveBeenCalledWith(true);
      expect(lifecycle.reloadApp).toHaveBeenCalled();
    });

    it('E4 restarts on the same page when the user signs out or the session ends', () => {
      startApp();
      identityChanged.next();
      expect(localConfig.setSignInExpected).not.toHaveBeenCalled();
      expect(lifecycle.reloadApp).toHaveBeenCalled();
    });

    it('E6/D5 tells the user, after the restart, that the device access ended', () => {
      startApp({ accessEnded: true });
      expect(show).toHaveBeenCalledWith(expect.any(String), 0, false, 'issue');
    });

    it('E6 says nothing when the device access did not end', () => {
      startApp();
      expect(show).not.toHaveBeenCalledWith(expect.any(String), 0, false, 'issue');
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

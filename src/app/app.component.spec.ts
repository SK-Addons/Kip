import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Injector, signal } from '@angular/core';
import { activationPromptMessage, AppComponent } from './app.component';
import { AppNetworkInitService } from './core/services/app-initNetwork.service';
import { provideRouter } from '@angular/router';
import { ConnectionStateMachine } from './core/services/connection-state-machine.service';
import { SoundService } from './core/services/sound.service';
import { ToastService } from './core/services/toast.service';
import { SessionScopeService } from './core/session/session-scope.service';

describe('AppComponent', () => {
  const appNetworkInitServiceStub = {
    startupStep: signal('Waiting for sign-in...'),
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
    /** What `AppComponent` shows the session from; null while the startup screen shows. */
    const shown = signal<Injector | null>(null);

    const connect = () => {
      machine.startHTTPDiscovery();
      machine.onHTTPDiscoverySuccess();
      machine.onWebSocketConnected();
    };

    beforeEach(() => {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      TestBed.overrideProvider(SessionScopeService, { useValue: { shown } });
      shown.set(TestBed.inject(Injector));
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

    it('adds no chime nor toast while there is no session: the startup tells, however long it lasts', () => {
      connect();
      TestBed.tick();
      shown.set(null);
      TestBed.tick();
      const show = vi.spyOn(TestBed.inject(ToastService), 'show').mockImplementation(() => undefined as never);

      for (let check = 0; check < 3; check++) {
        machine.startHTTPDiscovery();
        TestBed.tick();
        machine.onHTTPDiscoveryError('no answer');
        TestBed.tick();
      }
      connect();
      TestBed.tick();

      expect(chime).not.toHaveBeenCalled();
      expect(show).not.toHaveBeenCalled();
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

  it('shows the startup screen, with the step under way, while there is no session', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toBe('Waiting for sign-in...');
    expect(fixture.nativeElement.querySelector('kip-session-shell')).toBeNull();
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

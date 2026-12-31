import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Injector, signal } from '@angular/core';
import { activationPromptMessage, AppComponent } from './app.component';
import { AppNetworkInitService } from './core/session/app-network-init.service';
import { provideRouter } from '@angular/router';
import { ConnectionStateMachine } from './core/signalk/connection-state-machine.service';
import { SoundService } from './core/platform/sound.service';
import { UserActivationService } from './core/platform/user-activation.service';
import { ToastService } from './core/ui/toast.service';
import { SessionScopeService } from './core/session/session-scope.service';
import { WIDGET_DEFINITIONS } from './core/widget/widget-definition';

describe('AppComponent', () => {
  const appNetworkInitServiceStub = {
    startupStep: signal('Waiting for sign-in...'),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: WIDGET_DEFINITIONS, useValue: [] },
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

    afterEach(() => machine.stopWebSocket()); // clears the retry timer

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

    it('keeps one toast from the loss until the connection is back, and counts the retries in it', () => {
      const toast = TestBed.inject(ToastService);
      const pin = vi.spyOn(toast, 'pin').mockImplementation(() => undefined);
      const update = vi.spyOn(toast, 'updatePinned').mockImplementation(() => undefined);
      const unpin = vi.spyOn(toast, 'unpin').mockImplementation(() => undefined);
      connect();
      TestBed.tick();

      for (let attempt = 0; attempt < 3; attempt++) {
        machine.onWebSocketError('connection lost');
        TestBed.tick();
      }
      expect(pin.mock.calls).toEqual([['WebSocket connection failed. Retry attempt 1...', 'disconnected', true]]);
      expect(update.mock.calls).toEqual([['WebSocket connection failed. Retry attempt 2...'], ['WebSocket connection failed. Retry attempt 3...']]);

      unpin.mockClear();
      machine.onWebSocketConnected();
      TestBed.tick();
      expect(unpin).toHaveBeenCalledTimes(1);
      expect(pin).toHaveBeenCalledTimes(1);
    });

    it('adds no chime nor toast while there is no session: the startup tells, however long it lasts', () => {
      connect();
      TestBed.tick();
      shown.set(null);
      TestBed.tick();
      const pin = vi.spyOn(TestBed.inject(ToastService), 'pin').mockImplementation(() => undefined);

      for (let check = 0; check < 3; check++) {
        machine.startHTTPDiscovery();
        TestBed.tick();
        machine.onHTTPDiscoveryError('no answer');
        TestBed.tick();
      }
      connect();
      TestBed.tick();

      expect(chime).not.toHaveBeenCalled();
      expect(pin).not.toHaveBeenCalled();
    });
  });

  it('asks for a touch without a close button, until the touch', () => {
    const toast = TestBed.inject(ToastService);
    const pin = vi.spyOn(toast, 'pin').mockImplementation(() => undefined);
    const unpin = vi.spyOn(toast, 'unpin').mockImplementation(() => undefined);
    const activation = TestBed.inject(UserActivationService);
    TestBed.createComponent(AppComponent).detectChanges();
    activation.request('sound');
    TestBed.tick();
    expect(pin.mock.calls).toEqual([[expect.stringContaining('anywhere to turn on sounds'), 'issue', false]]);

    unpin.mockClear();
    document.dispatchEvent(new Event('click'));
    TestBed.tick();
    expect(unpin).toHaveBeenCalledTimes(1);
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
    [[], true, null],
    [['sound'], true, 'Tap anywhere to turn on sounds.'],
    [['screen'], true, 'Tap anywhere to keep the screen on.'],
    [['screen', 'sound'], true, 'Tap anywhere to turn on sounds and keep the screen on.'],
    [['sound', 'screen', 'sound'], false, 'Click anywhere to turn on sounds and keep the screen on.']
  ] as const)('%j, touch: %s', (needs, touch, expected) => {
    expect(activationPromptMessage(needs, touch)).toBe(expected);
  });
});

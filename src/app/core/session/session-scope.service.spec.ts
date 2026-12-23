import { Component, createEnvironmentInjector, EnvironmentInjector, inject, ProviderToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppComponent } from '../../app.component';
import { splitShellGuard } from '../guards/split-shell.guard';
import { AppNetworkInitService } from '../services/app-initNetwork.service';
import { ConnectionStateMachine } from '../services/connection-state-machine.service';
import { DataService } from '../services/data.service';
import { DialogService } from '../services/dialog.service';
import { ScreenService } from '../services/screen.service';
import { SignalKDeltaService } from '../services/signalk-delta.service';
import { SignInService } from './sign-in.service';
import { SESSION_PROVIDERS, SESSION_SERVICES } from './session-providers';
import { SessionScopeService } from './session-scope.service';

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
        // The other specs find these services in the app's injector (src/test-providers.ts). Here, as in KIP, only the session has them.
        ...SESSION_SERVICES.map(service => ({
          provide: service,
          useFactory: () => {
            askedOutside.push(service.name);
            throw new Error(`${service.name} asked for outside the session`);
          }
        })),
        { provide: AppNetworkInitService, useValue: { startSession: started, bootstrapStatus$: new BehaviorSubject('ready') } },
        provideRouter([{ path: '**', component: TestPageComponent, canMatch: [splitShellGuard] }])
      ]
    });
    scope = TestBed.inject(SessionScopeService);
  });

  it('has no session before it starts', () => {
    expect(scope.injector()).toBeNull();
  });

  it('starts the session with the session\'s own configuration', async () => {
    expect(await scope.start()).toBe('start');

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

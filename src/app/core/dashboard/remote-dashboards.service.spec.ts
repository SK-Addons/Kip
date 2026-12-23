import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RemoteDashboardsService } from './remote-dashboards.service';
import { SignalkRequestsService } from '../signalk/signalk-requests.service';
import { AuthenticationService } from '../session/authentication.service';
import { LocalConfigService } from '../config/local-config.service';
import { sessionOf } from '../../../test-helpers/session.test-helper';

describe('RemoteDashboardsService', () => {
  const putRequest = vi.fn().mockReturnValue('request-1');

  /** Starts the service for a session that may, or may not, change data. */
  const kipUUID = signal('display-1');
  const start = (canWrite: boolean): RemoteDashboardsService => {
    putRequest.mockClear();
    kipUUID.set('display-1');
    TestBed.configureTestingModule({
      providers: [
        { provide: SignalkRequestsService, useValue: { putRequest } },
        { provide: LocalConfigService, useValue: { kipUUID, unsubscribeRemoteSources: signal(false) } },
        { provide: AuthenticationService, useValue: { identityChanged$: new Subject<void>(), identity: signal('none'), isSignedIn: signal(false), canWrite: signal(canWrite), session: signal(sessionOf(canWrite ? 'user' : 'anonymous', { level: canWrite ? 'readwrite' : null })) } }
      ]
    });
    return TestBed.inject(RemoteDashboardsService);
  };

  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));

  it('clears this display\'s remote control paths on the server when it starts', () => {
    expect(start(true)).toBeTruthy();
    expect(putRequest).toHaveBeenCalledTimes(3);
  });

  it('clears the old id from the server when a reset of the connection gives this display a new one', () => {
    start(true);
    TestBed.tick();
    putRequest.mockClear();

    kipUUID.set('display-2');
    TestBed.tick();

    const displayIds = putRequest.mock.calls.map(([, payload]) => (payload as { displayId: string }).displayId);
    expect(displayIds).toEqual(['display-1', 'display-1', 'display-1']);
  });

  it('asks another display to show a dashboard', () => {
    const service = start(true);
    putRequest.mockClear();

    expect(service.requestActiveScreen('display-2', 1, 'Remote Control')).toBe('request-1');
    expect(putRequest).toHaveBeenCalledExactlyOnceWith('self.kip.remote.requestActiveScreen', { displayId: 'display-2', screenIdx: 1 }, 'display-1', 'Remote Control');
  });

  it('D16 sends no remote control command for a session that may not change data', () => {
    const service = start(false);
    expect(service.requestActiveScreen('display-2', 1)).toBeNull();
    expect(putRequest).not.toHaveBeenCalled();
  });
});

import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RemoteDashboardsService } from './remote-dashboards.service';
import { SignalkRequestsService } from './signalk-requests.service';
import { AuthenticationService } from '../session/authentication.service';
import { sessionOf } from '../../../test-helpers/session.test-helper';

describe('RemoteDashboardsService', () => {
  const putRequest = vi.fn().mockReturnValue('request-1');

  /** Starts the service for a session that may, or may not, change data. */
  const start = (canWrite: boolean): RemoteDashboardsService => {
    putRequest.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: SignalkRequestsService, useValue: { putRequest } },
        { provide: AuthenticationService, useValue: { identityChanged$: new Subject<void>(), identity: signal('browser'), isSignedIn: signal(false), canWrite: signal(canWrite), session: signal(sessionOf(canWrite ? 'user' : 'anonymous', { level: canWrite ? 'readwrite' : null })) } }
      ]
    });
    return TestBed.inject(RemoteDashboardsService);
  };

  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));

  it('clears this display\'s remote control paths on the server when it starts', () => {
    expect(start(true)).toBeTruthy();
    expect(putRequest).toHaveBeenCalledTimes(3);
  });

  it('D16 sends no remote control command for a session that may not change data', () => {
    start(false);
    expect(putRequest).not.toHaveBeenCalled();
  });
});

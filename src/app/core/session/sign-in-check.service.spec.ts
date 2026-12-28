import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, type TestRequest } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpError } from '../interfaces/signalk-http.interfaces';
import { DialogService } from '../ui/dialog.service';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { AuthenticationService } from './authentication.service';
import { SignInCheckService, type TCheckedSignIn } from './sign-in-check.service';
import { StartupRetryService } from './startup-retry.service';

const SERVER = 'http://boat.local:3000';
const LOGIN = `${SERVER}/signalk/v1/auth/login`;
const FILES = `${SERVER}/signalk/v1/applicationData/user/kip`;
const fileOf = (version: number) => `${FILES}/${version}/default`;
const OPEN_ID = `${FILES}/13/activeProfile`;
const STATUS = `${SERVER}/skServer/loginStatus`;
const NEWER = { app: { configVersion: 99 }, theme: null, dashboards: [] };

describe('SignInCheckService (R4 in session-scenarios.md)', () => {
  let service: SignInCheckService;
  let http: HttpTestingController;
  let result: Promise<TCheckedSignIn>;
  const openStartFreshDialog = vi.fn();
  const answer = vi.fn<() => Promise<boolean>>();
  const login = vi.fn<() => Promise<ISkHttpError | null>>();
  const wanted = vi.fn<() => boolean>();
  const identity = signal('user:skipper');

  /** The next request, once the service has sent it. */
  const request = (url: string): Promise<TestRequest> => vi.waitFor(() => http.expectOne(url));
  const signedInOnTheSide = async (): Promise<void> => (await request(LOGIN)).flush({ token: 'crew-token' });
  const answers = (fresh: boolean) => answer.mockResolvedValue(fresh);
  /** The user's open profile, read. */
  const ownProfile = async (document: unknown): Promise<void> => {
    (await request(OPEN_ID)).flush('p-1');
    (await request(`${FILES}/13/profiles/p-1`)).flush({ name: 'Mine', ...document as object });
  };
  const noProfile = async (): Promise<void> => {
    (await request(OPEN_ID)).flush('', { status: 404, statusText: 'none' });
    (await request(`${FILES}/13/profiles?keys=true`)).flush('', { status: 404, statusText: 'none' });
  };

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    openStartFreshDialog.mockReset();
    login.mockReset().mockResolvedValue(null);
    wanted.mockReset().mockReturnValue(true);
    identity.set('user:skipper');
    TestBed.configureTestingModule({
      providers: [
        { provide: SignalKConnectionService, useValue: {
          serverUrl: SERVER, serverServiceEndpoint$: new BehaviorSubject({ operation: 2, httpServiceUrl: `${SERVER}/signalk/v1/api/` })
        } },
        { provide: AuthenticationService, useValue: { login, identity } },
        { provide: DialogService, useValue: { openStartFreshDialog } },
        { provide: StartupRetryService, useValue: { answer } }
      ]
    });
    service = TestBed.inject(SignInCheckService);
    http = TestBed.inject(HttpTestingController);
    result = service.signIn('crew', 'secret', wanted);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  it('looks as the new user, without the browser\'s session cookie: who is signed in stays so', async () => {
    const aside = await request(LOGIN);
    expect(aside.request.credentials).toBe('omit');
    expect(aside.request.headers.has('authorization')).toBe(false);
    aside.flush({ token: 'crew-token' });

    const read = await request(OPEN_ID);
    expect(read.request.credentials).toBe('omit');
    expect(read.request.headers.get('authorization')).toBe('JWT crew-token');
    read.flush('p-1');
    (await request(`${FILES}/13/profiles/p-1`)).flush({ name: 'Mine', app: { configVersion: 13 }, theme: null, dashboards: [] });

    expect(await result).toBe('signed-in');
    expect(openStartFreshDialog).not.toHaveBeenCalled();
  });

  it('leaves a refused look to the sign-in, which gives the server\'s error', async () => {
    login.mockResolvedValue({ reason: 'unauthorized', statusCode: 401, message: 'Invalid' });
    (await request(LOGIN)).flush('Invalid', { status: 401, statusText: 'Unauthorized' });

    expect(await result).toMatchObject({ reason: 'unauthorized' });
    expect(login).toHaveBeenCalledOnce();
  });

  it('does not sign in, nor ask, once the user closed the sign-in', async () => {
    wanted.mockReturnValue(false);
    await signedInOnTheSide();
    await ownProfile(NEWER);
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readwrite' });

    expect(await result).toBe('canceled');
    expect(openStartFreshDialog).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
  });

  it('forgets the answer when the sign-in then fails', async () => {
    answers(true);
    login.mockResolvedValue({ reason: 'network', statusCode: 0, message: '' });
    await signedInOnTheSide();
    await ownProfile(NEWER);
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readwrite' });

    expect(await result).toMatchObject({ reason: 'network' });
    expect(service.takeAgreement('user:crew')).toBe(false);
  });

  it('asks nothing to the user already there: signing in again starts no other session', async () => {
    identity.set('user:crew');
    await signedInOnTheSide();
    await ownProfile(NEWER);
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readwrite' });

    expect(await result).toBe('signed-in');
    expect(openStartFreshDialog).not.toHaveBeenCalled();
  });

  it('asks about a configuration of KIP 2 too', async () => {
    answers(false);
    await signedInOnTheSide();
    await noProfile();
    (await request(fileOf(11))).flush('', { status: 404, statusText: 'none' });
    (await request(fileOf(9))).flush({ app: { configVersion: 10 } });
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readwrite' });

    expect(await result).toBe('canceled');
    expect(openStartFreshDialog).toHaveBeenCalledWith(expect.stringContaining('too old'));
  });

  it('leaves the rest to the sign-in when the user has no configuration', async () => {
    await signedInOnTheSide();
    await noProfile();
    for (const file of [11, 9]) (await request(fileOf(file))).flush('', { status: 404, statusText: 'none' });

    expect(await result).toBe('signed-in');
  });

  it('leaves the rest to the sign-in when the configuration cannot be read', async () => {
    await signedInOnTheSide();
    (await request(OPEN_ID)).flush('', { status: 500, statusText: 'no' });

    expect(await result).toBe('signed-in');
  });

  it('changes nothing when the user cancels', async () => {
    answers(false);
    await signedInOnTheSide();
    await ownProfile(NEWER);
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readwrite' });

    expect(await result).toBe('canceled');
    expect(openStartFreshDialog).toHaveBeenCalledWith(expect.stringContaining('newer, unsupported version'));
    expect(login).not.toHaveBeenCalled();
    expect(service.takeAgreement('user:crew')).toBe(false);
  });

  it('signs in when they start fresh, and remembers it once, for them only', async () => {
    answers(true);
    await signedInOnTheSide();
    await ownProfile(NEWER);
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readwrite' });

    expect(await result).toBe('signed-in');
    expect(service.takeAgreement('user:crew')).toBe(true);
    expect(service.takeAgreement('user:crew')).toBe(false);
  });

  it('asks nothing to a read-only user, who has nothing to replace', async () => {
    await signedInOnTheSide();
    await ownProfile(NEWER);
    (await request(STATUS)).flush({ status: 'loggedIn', username: 'crew', userLevel: 'readonly' });

    expect(await result).toBe('signed-in');
    expect(openStartFreshDialog).not.toHaveBeenCalled();
  });
});

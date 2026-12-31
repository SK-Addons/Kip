import { createEnvironmentInjector, EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { ISession } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from './application-data-api-client.service';
import { ToastService } from '../ui/toast.service';
import { AppLifecycleService } from '../platform/app-lifecycle.service';
import { ConfigWriterService } from './config-writer.service';
import { readBrowserProfiles, type IConfigOperation, type IDashboardsOperation } from './config-targets';
import type { IEntryLocation, INamedConfig } from './config-entries';
import { keepBrowserProfiles } from '../../../test-helpers/config.test-helper';

const ok: ISkHttpResult<unknown> = { ok: true, statusCode: 200, data: null };
const failure = (reason: 'network' | 'unauthorized' | 'server' | 'cancelled' | 'not-found', statusCode?: number): ISkHttpResult<unknown> =>
  ({ ok: false, error: { reason, statusCode, message: reason } });
const MINE: IEntryLocation = { collection: 'profiles', id: 'p-1' };
const op = (key: IConfigOperation['key'], value: unknown, identity = 'user:captain', location = MINE): IConfigOperation => ({ key, value, identity, location });
const change = (id: string, location = MINE): IDashboardsOperation =>
  ({ patch: [{ op: 'add', path: '/dashboards/-', value: { id } }], dashboards: [], identity: 'user:captain', location });
const entry = { name: 'Mine', app: null, theme: null, dashboards: [] } as unknown as INamedConfig;

describe('ConfigWriterService', () => {
  let writer: ConfigWriterService;
  let patch: ReturnType<typeof vi.fn>;
  let write: ReturnType<typeof vi.fn>;
  let session: ReturnType<typeof signal<ISession>>;
  let identity: ReturnType<typeof signal<string>>;
  let refreshLoginStatus: ReturnType<typeof vi.fn>;
  let toastError: ReturnType<typeof vi.fn>;
  let toastWarning: ReturnType<typeof vi.fn>;
  const ready = signal(true);
  const visible = signal(true);

  beforeEach(() => {
    vi.useFakeTimers();
    patch = vi.fn().mockResolvedValue(ok);
    write = vi.fn().mockResolvedValue(ok);
    session = signal(sessionOf('user', { name: 'captain', level: 'readwrite' }));
    identity = signal('user:captain');
    refreshLoginStatus = vi.fn();
    toastError = vi.fn();
    toastWarning = vi.fn().mockReturnValue({ dismiss: vi.fn() });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { session, identity, refreshLoginStatus, identityChanged$: new Subject<void>() } },
        { provide: ApplicationDataApiClientService, useValue: { patch, write, ready } },
        { provide: ToastService, useValue: { error: toastError, warning: toastWarning } },
        { provide: AppLifecycleService, useValue: { visible } }
      ]
    });
    writer = TestBed.inject(ConfigWriterService);
    writer.setActive(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('sends a change at once, and the ones that follow it quickly in one request, with the last value of each', async () => {
    writer.queue([op('nightModeBrightness', 0.2)]);
    await vi.advanceTimersByTimeAsync(1);
    expect(patch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(100);
    writer.queue([op('nightModeBrightness', 0.25)]);
    writer.queue([op('nightModeBrightness', 0.3), op('autoNightMode', true)]);
    expect(writer.pendingWrites()).toBe(2);

    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch.mock.calls[1][2]).toEqual([
      { op: 'add', path: '/profiles/p-1/app/nightModeBrightness', value: 0.3 },
      { op: 'add', path: '/profiles/p-1/app/autoNightMode', value: true }
    ]);
    expect(writer.pendingWrites()).toBe(0);
  });

  it('sends what waits as soon as KIP is hidden, before a phone may freeze or end it', async () => {
    writer.queue([op('nightModeBrightness', 0.2)]);
    await vi.advanceTimersByTimeAsync(1);
    writer.queue([op('nightModeBrightness', 0.3)]);

    visible.set(false);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(1);

    expect(patch).toHaveBeenCalledTimes(2);
    visible.set(true);
    TestBed.tick();
  });

  it('drops what waits when the whole configuration is replaced', async () => {
    writer.queue([op('nightModeBrightness', 0.2)]);
    await vi.advanceTimersByTimeAsync(1);
    writer.queue([op('nightModeBrightness', 0.3)]);

    writer.discard();
    await vi.advanceTimersByTimeAsync(1000);

    expect(patch).toHaveBeenCalledTimes(1);
    expect(writer.pendingWrites()).toBe(0);
  });

  it('drops what waits when the session ends: no timer sends it later', async () => {
    writer.queue([op('nightModeBrightness', 0.2)]);
    await vi.advanceTimersByTimeAsync(1);
    writer.queue([op('nightModeBrightness', 0.3)]);

    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('when the session ends, takes its notice away and tells nothing of a write still under way', async () => {
    patch.mockResolvedValue(failure('network'));
    writer.queue([op('splitShellSide', 'right')]);
    await vi.advanceTimersByTimeAsync(5_000 + 15_000 + 60_000 + 500);
    expect(toastWarning).toHaveBeenCalledTimes(1);
    let answer: (result: ISkHttpResult<unknown>) => void = () => undefined;
    patch.mockReturnValue(new Promise(resolve => answer = resolve));
    await vi.advanceTimersByTimeAsync(60_000);

    TestBed.resetTestingModule();
    answer(failure('server', 500));
    await vi.advanceTimersByTimeAsync(1);

    expect(toastWarning.mock.results[0].value.dismiss).toHaveBeenCalled();
    expect(toastWarning).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('saves nothing while paused, then what waited', async () => {
    writer.setActive(false);
    writer.queue([op('splitShellSide', 'right')]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(patch).not.toHaveBeenCalled();

    writer.setActive(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('drops a change made for another identity than the session\'s', async () => {
    writer.queue([op('splitShellSide', 'right', 'user:skipper')]);

    await vi.advanceTimersByTimeAsync(500);

    expect(patch).not.toHaveBeenCalled();
    expect(writer.pendingWrites()).toBe(0);
  });

  it('tries again later when the server cannot be reached, and tells the user after a minute', async () => {
    patch.mockResolvedValue(failure('network'));
    writer.queue([op('splitShellSide', 'right')]);

    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(writer.pendingWrites()).toBe(1);

    await vi.advanceTimersByTimeAsync(5_000 + 15_000 + 60_000);
    expect(patch).toHaveBeenCalledTimes(4);
    expect(toastWarning).toHaveBeenCalledTimes(1);

    patch.mockResolvedValue(ok);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(writer.pendingWrites()).toBe(0);
    expect(writer.lastError()).toBeNull();
    expect(toastWarning.mock.results[0].value.dismiss).toHaveBeenCalled();
  });

  it('E5 D9 keeps changes in memory once the server refuses them because the rights were lowered', async () => {
    patch.mockResolvedValue(failure('unauthorized', 401));
    const readOnly = sessionOf('user', { name: 'captain', level: 'readonly' });
    refreshLoginStatus.mockImplementation(async () => { session.set(readOnly); return readOnly; });
    writer.queue([op('splitShellSide', 'right')]);

    await vi.advanceTimersByTimeAsync(500);

    expect(refreshLoginStatus).toHaveBeenCalledWith({ force: true });
    expect(writer.access().storage).toBe('server-read-only');
    expect(toastWarning).toHaveBeenCalledTimes(1);

    writer.queue([op('autoNightMode', true)]);
    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a conflict (409)', { ok: false, error: { reason: 'server', statusCode: 409, message: 'Patch test failed' } }],
    ['a failed test on a 2.38 server (500)', { ok: false, error: { reason: 'server', statusCode: 500, message: 'Patch test failed' } }],
    ['a server error on dashboard changes (500)', { ok: false, error: { reason: 'server', statusCode: 500, message: 'Internal error' } }]
  ] as const)('drops what waits after %s, and asks to read the configuration again, without trying again', async (_, conflict) => {
    patch.mockResolvedValue(conflict);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    writer.queue([op('splitShellSide', 'right')]);
    writer.queueDashboards({ patch: [{ op: 'test', path: '/dashboards/0/id', value: 'a' }], dashboards: [], identity: 'user:captain', location: MINE });

    await vi.advanceTimersByTimeAsync(500 + 60_000);

    expect(patch).toHaveBeenCalledTimes(1);
    expect(writer.pendingWrites()).toBe(0);
    expect(writer.conflicts()).toBe(1);
    expect(toastError).not.toHaveBeenCalled();
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('sends the dashboards\' changes in order, after the failed ones when it tries again', async () => {
    patch.mockResolvedValueOnce(failure('network')).mockResolvedValue(ok);
    writer.queueDashboards(change('a'));
    await vi.advanceTimersByTimeAsync(1);
    writer.queueDashboards(change('b'));

    await vi.advanceTimersByTimeAsync(5_000);

    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch.mock.calls[1][2]).toEqual([
      { op: 'add', path: '/profiles/p-1/dashboards/-', value: { id: 'a' } },
      { op: 'add', path: '/profiles/p-1/dashboards/-', value: { id: 'b' } }
    ]);
  });

  it.each([
    ['a wrong patch (400)', failure('server', 400)],
    ['a missing file (404)', failure('not-found', 404)]
  ])('drops changes the server refuses for %s, says so, and does not try again', async (_, refusal) => {
    patch.mockResolvedValue(refusal);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writer.queue([op('splitShellSide', 'right')]);

    await vi.advanceTimersByTimeAsync(500 + 60_000);

    expect(patch).toHaveBeenCalledTimes(1);
    expect(writer.pendingWrites()).toBe(0);
    expect(toastError).toHaveBeenCalledExactlyOnceWith('Changes not saved: the server refused them.');
  });

  it('does not send an older value again over a newer one saved meanwhile', async () => {
    let answer: (result: ISkHttpResult<unknown>) => void = () => undefined;
    patch.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
    writer.queue([op('nightModeBrightness', 0.3)]);
    await vi.advanceTimersByTimeAsync(1);

    writer.queue([op('nightModeBrightness', 0.5)]);
    answer(failure('network'));
    await vi.advanceTimersByTimeAsync(500 + 60_000);

    const sent = patch.mock.calls.map(call => call[2][0].value);
    expect(sent).toEqual([0.3, 0.5]);
  });

  /** A session of its own: a writer belongs to whoever it was created for. */
  const startWithoutAccount = () => {
    keepBrowserProfiles({ activeProfile: 'p-1', profiles: { 'p-1': entry } });
    session.set(sessionOf('anonymous'));
    identity.set('none');
    writer = createEnvironmentInjector([ConfigWriterService], TestBed.inject(EnvironmentInjector)).get(ConfigWriterService);
    writer.setActive(true);
  };

  it.each([
    ['user:crew', 'user'],
    ['open', 'open']
  ] as const)('reads and writes nothing in this browser once its session is over: not for %s', async (next, kind) => {
    startWithoutAccount();
    const before = { ...localStorage };
    session.set(sessionOf(kind));
    identity.set(next);

    expect(await writer.browserReaders().profiles.list()).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
    localStorage.setItem('appConfig', '{"configVersion":12}');
    expect(writer.browserReaders().earlier()).toBeNull();
    localStorage.removeItem('appConfig');
    expect({ ...localStorage }).toEqual(before);
  });

  it('C2 reads this browser\'s profiles whatever the session\'s storage, for a first sign-in that offers to keep them', async () => {
    keepBrowserProfiles({ activeProfile: 'p-1', profiles: { 'p-1': entry } });
    localStorage.setItem('appConfig', '{"configVersion":12}');

    expect(await writer.browserReaders().profiles.list()).toMatchObject({ ok: true, data: [{ id: 'p-1', name: 'Mine' }] });
    expect(writer.browserReaders().earlier()).toMatchObject({ app: { configVersion: 12 } });
  });

  it('writes each change in this browser before queue returns, so a reload right after keeps it', async () => {
    startWithoutAccount();
    const theme = () => readBrowserProfiles()!.profiles!['p-1'].theme;
    writer.queue([op('themeName', 'day', 'none')]);
    expect(theme()).toEqual({ themeName: 'day' });
    await vi.advanceTimersByTimeAsync(0);
    writer.queue([op('themeName', 'night', 'none')]);

    expect(theme()).toEqual({ themeName: 'night' });
  });

  it('saves in this browser without an account', async () => {
    startWithoutAccount();
    writer.queue([op('themeName', 'night', 'none')]);

    await vi.advanceTimersByTimeAsync(500);

    expect(patch).not.toHaveBeenCalled();
    expect(readBrowserProfiles()!.profiles!['p-1'].theme).toEqual({ themeName: 'night' });
  });

  describe('profiles and templates', () => {
    const OTHER: IEntryLocation = { collection: 'profiles', id: 'p-2' };
    const TEMPLATE: IEntryLocation = { collection: 'templates', id: 't-1' };

    it('CF-B4 keeps the changes of a profile no longer open: they still go to it', async () => {
      writer.setActive(false);
      writer.queue([op('autoNightMode', true), op('autoNightMode', false, 'user:captain', OTHER)]);
      writer.setActive(true);
      await writer.flushNow();

      // One request per profile: a conflict tells which one changed elsewhere.
      expect(patch.mock.calls.map(([, , operations]) => operations)).toEqual([
        [{ op: 'add', path: '/profiles/p-1/app/autoNightMode', value: true }],
        [{ op: 'add', path: '/profiles/p-2/app/autoNightMode', value: false }]
      ]);
    });

    it('drops only what waits for the entry replaced, and does not try again what of it was under way', async () => {
      patch.mockResolvedValueOnce(failure('network')).mockResolvedValue(ok);
      writer.queue([op('autoNightMode', true)]);
      writer.queueDashboards(change('a', OTHER));
      await vi.advanceTimersByTimeAsync(1);
      writer.queue([op('nightModeBrightness', 0.3)]);

      writer.discard(MINE);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(patch).toHaveBeenCalledTimes(2);
      expect(patch.mock.calls[1][2]).toEqual([{ op: 'add', path: '/profiles/p-2/dashboards/-', value: { id: 'a' } }]);
    });

    it('CF-B1/CF-G7 a whole profile saved, or all of them replaced, drops what waits for them first', async () => {
      writer.setActive(false);
      writer.queue([op('autoNightMode', true), op('autoNightMode', true, 'user:captain', OTHER)]);

      await writer.profiles().saveOpen('p-1', entry);
      expect(writer.pendingWrites()).toBe(1);
      await writer.profiles().replaceAll([['p-9', entry]], 'p-9');
      expect(writer.pendingWrites()).toBe(0);
      expect(write.mock.calls.map(call => call[2])).toEqual(['profiles/p-1']);
      expect(patch.mock.calls.at(-1)?.[2][0].path).toBe('/profiles');
    });

    it('CF-G7 does not try again a change under way to a profile Start fresh replaced', async () => {
      let answer: (result: ISkHttpResult<unknown>) => void = () => undefined;
      patch.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
      writer.queue([op('autoNightMode', true)]);
      await vi.advanceTimersByTimeAsync(1);

      await writer.profiles().replaceAll([['p-9', entry]], 'p-9');
      answer(failure('network'));
      await vi.advanceTimersByTimeAsync(60_000);

      expect(patch.mock.calls.filter(([, , operations]) => operations[0].path.startsWith('/profiles/p-1'))).toHaveLength(1);
      expect(writer.pendingWrites()).toBe(0);
    });

    it('CF-P1 drops only what waits for the profile in conflict; the others\' changes go on', async () => {
      patch.mockResolvedValueOnce({ ok: false, error: { reason: 'server', statusCode: 409, message: 'Patch test failed' } }).mockResolvedValue(ok);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      writer.queue([op('autoNightMode', true, 'user:captain', OTHER)]);
      await vi.advanceTimersByTimeAsync(1);
      writer.queue([op('autoNightMode', false)]);

      await vi.advanceTimersByTimeAsync(1000);

      expect(writer.conflictedEntries()).toEqual([OTHER]);
      expect(patch).toHaveBeenCalledTimes(2);
      expect(patch.mock.calls[1][2]).toEqual([{ op: 'add', path: '/profiles/p-1/app/autoNightMode', value: false }]);
    });

    it('goes on with the others\' changes after one profile\'s are refused', async () => {
      patch.mockResolvedValueOnce(failure('server', 400)).mockResolvedValue(ok);
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      writer.setActive(false);
      writer.queue([op('autoNightMode', true, 'user:captain', OTHER), op('autoNightMode', false)]);
      writer.setActive(true);

      await vi.advanceTimersByTimeAsync(2000);

      expect(patch).toHaveBeenCalledTimes(2);
      expect(writer.pendingWrites()).toBe(0);
    });

    it('CF-B3 a profile deleted drops what waits for it', async () => {
      writer.setActive(false);
      writer.queue([op('autoNightMode', true, 'user:captain', OTHER)]);

      await writer.profiles().remove('p-2');

      expect(writer.pendingWrites()).toBe(0);
      expect(patch).toHaveBeenCalledExactlyOnceWith('user', 13, [{ op: 'remove', path: '/profiles/p-2' }]);
    });

    it('sends the changes of a template to Global, in a request of its own', async () => {
      writer.setActive(false);
      writer.queue([op('autoNightMode', true), op('autoNightMode', false, 'user:captain', TEMPLATE)]);
      writer.setActive(true);

      await writer.flushNow();

      expect(patch.mock.calls).toEqual([
        ['user', 13, [{ op: 'add', path: '/profiles/p-1/app/autoNightMode', value: true }]],
        ['global', 13, [{ op: 'add', path: '/templates/t-1/app/autoNightMode', value: false }]]
      ]);
    });

    it('CF-B4 flushNow waits for the batch under way, then sends what waits, before another profile opens', async () => {
      let answer: (result: ISkHttpResult<unknown>) => void = () => undefined;
      patch.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
      writer.queue([op('autoNightMode', true)]);
      await vi.advanceTimersByTimeAsync(1);
      writer.queue([op('nightModeBrightness', 0.3)]);

      let done = false;
      const flushed = writer.flushNow().then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(false);
      answer(ok);
      await flushed;

      expect(patch).toHaveBeenCalledTimes(2);
      expect(writer.pendingWrites()).toBe(0);
    });

    it('flushNow ends when what waits fails, leaving it to be tried again', async () => {
      patch.mockResolvedValue(failure('network'));
      writer.setActive(false);
      writer.queue([op('autoNightMode', true)]);
      writer.setActive(true);

      await writer.flushNow();

      expect(patch).toHaveBeenCalledTimes(1);
      expect(writer.pendingWrites()).toBe(1);
    });
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { ISession } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { AuthenticationService } from '../session/authentication.service';
import { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { ToastService } from '../services/toast.service';
import { ConfigWriterService } from './config-writer.service';
import type { IConfigOperation } from './config-targets';

const ok: ISkHttpResult<unknown> = { ok: true, statusCode: 200, data: null };
const failure = (reason: 'network' | 'unauthorized' | 'server' | 'cancelled', statusCode?: number): ISkHttpResult<unknown> =>
  ({ ok: false, error: { reason, statusCode, message: reason } });
const op = (key: IConfigOperation['key'], value: unknown, identity = 'user:captain'): IConfigOperation => ({ key, value, identity });

describe('ConfigWriterService', () => {
  let writer: ConfigWriterService;
  let patch: ReturnType<typeof vi.fn>;
  let session: ReturnType<typeof signal<ISession>>;
  let identity: ReturnType<typeof signal<string>>;
  let refreshLoginStatus: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  const ready = signal(true);

  beforeEach(() => {
    vi.useFakeTimers();
    patch = vi.fn().mockResolvedValue(ok);
    session = signal(sessionOf('user', { name: 'captain', level: 'readwrite' }));
    identity = signal('user:captain');
    refreshLoginStatus = vi.fn();
    toastShow = vi.fn().mockReturnValue({ dismiss: vi.fn() });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { session, identity, refreshLoginStatus, identityChanged$: new Subject<void>() } },
        { provide: ApplicationDataApiClientService, useValue: { patch, ready } },
        { provide: ToastService, useValue: { show: toastShow } }
      ]
    });
    writer = TestBed.inject(ConfigWriterService);
    writer.setActive(true);
  });

  afterEach(() => vi.useRealTimers());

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
      { op: 'add', path: '/default/app/nightModeBrightness', value: 0.3 },
      { op: 'add', path: '/default/app/autoNightMode', value: true }
    ]);
    expect(writer.pendingWrites()).toBe(0);
  });

  it('sends what waits when the page is hidden or closed', async () => {
    writer.queue([op('nightModeBrightness', 0.2)]);
    await vi.advanceTimersByTimeAsync(1);
    writer.queue([op('nightModeBrightness', 0.3)]);

    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(1);

    expect(patch).toHaveBeenCalledTimes(2);
  });

  it('saves nothing while paused, then what waited', async () => {
    writer.setActive(false);
    writer.queue([op('instanceName', 'Helm')]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(patch).not.toHaveBeenCalled();

    writer.setActive(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('drops a change made for another identity than the session\'s', async () => {
    writer.queue([op('instanceName', 'Helm', 'user:skipper')]);

    await vi.advanceTimersByTimeAsync(500);

    expect(patch).not.toHaveBeenCalled();
    expect(writer.pendingWrites()).toBe(0);
  });

  it('tries again later when the server cannot be reached, and tells the user after a minute', async () => {
    patch.mockResolvedValue(failure('network'));
    writer.queue([op('instanceName', 'Helm')]);

    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(writer.pendingWrites()).toBe(1);

    await vi.advanceTimersByTimeAsync(5_000 + 15_000 + 60_000);
    expect(patch).toHaveBeenCalledTimes(4);
    expect(toastShow).toHaveBeenCalledTimes(1);

    patch.mockResolvedValue(ok);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(writer.pendingWrites()).toBe(0);
    expect(writer.lastError()).toBeNull();
    expect(toastShow.mock.results[0].value.dismiss).toHaveBeenCalled();
  });

  it('E5 D9 keeps changes in memory once the server refuses them because the rights were lowered', async () => {
    patch.mockResolvedValue(failure('unauthorized', 401));
    const readOnly = sessionOf('user', { name: 'captain', level: 'readonly' });
    refreshLoginStatus.mockImplementation(async () => { session.set(readOnly); return readOnly; });
    writer.queue([op('instanceName', 'Helm')]);

    await vi.advanceTimersByTimeAsync(500);

    expect(refreshLoginStatus).toHaveBeenCalledWith({ force: true });
    expect(writer.access().storage).toBe('server-read-only');
    expect(toastShow).toHaveBeenCalledTimes(1);

    writer.queue([op('autoNightMode', true)]);
    await vi.advanceTimersByTimeAsync(500);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('drops changes the server refuses as wrong, without trying again', async () => {
    patch.mockResolvedValue(failure('server', 409));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writer.queue([op('instanceName', 'Helm')]);

    await vi.advanceTimersByTimeAsync(500 + 60_000);

    expect(patch).toHaveBeenCalledTimes(1);
    expect(writer.pendingWrites()).toBe(0);
  });

  it('saves in this browser without an account', async () => {
    session.set(sessionOf('anonymous'));
    identity.set('browser');
    writer.queue([op('themeName', 'night', 'browser')]);

    await vi.advanceTimersByTimeAsync(500);

    expect(patch).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('themeConfig')!)).toEqual({ themeName: 'night' });
    localStorage.clear();
  });
});

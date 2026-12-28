import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { StorageService } from './storage.service';
import { ApplicationDataApiClientService } from './application-data-api-client.service';

const ok = <T>(data: T): ISkHttpResult<T> => ({ ok: true, statusCode: 200, data });
const failed = (statusCode: number, reason: 'unauthorized' | 'not-found' | 'server' | 'network' = 'server'): ISkHttpResult<never> =>
  ({ ok: false, error: { reason, statusCode, message: `failed ${statusCode}` } });

describe('StorageService', () => {
  let service: StorageService;
  let client: {
    ready: ReturnType<typeof signal<boolean>>;
    waitUntilReady: ReturnType<typeof vi.fn>;
    read: ReturnType<typeof vi.fn>;
    listKeys: ReturnType<typeof vi.fn>;
    write: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    client = {
      ready: signal(true),
      waitUntilReady: vi.fn().mockResolvedValue(true),
      read: vi.fn(),
      listKeys: vi.fn(),
      write: vi.fn().mockResolvedValue(ok(null)),
      patch: vi.fn().mockResolvedValue(ok(null))
    };
    TestBed.configureTestingModule({
      providers: [StorageService, { provide: ApplicationDataApiClientService, useValue: client }]
    });
    service = TestBed.inject(StorageService);
  });

  it('saves a whole configuration through the write queue', async () => {
    const config = { app: null, theme: null, dashboards: [] };

    await service.setConfig('user', 'default', config);

    expect(client.write).toHaveBeenCalledWith('user', 13, 'default', config);
  });

  it('lists the configurations of both scopes', async () => {
    client.listKeys.mockImplementation((scope: string) => Promise.resolve(ok(scope === 'global' ? ['fleet'] : ['default'])));

    expect(await service.listConfigs()).toEqual([{ scope: 'global', name: 'fleet' }, { scope: 'user', name: 'default' }]);
  });

  it('leaves alone the profiles and templates the engine keeps in the current file', async () => {
    client.listKeys.mockImplementation((scope: string) => Promise.resolve(ok(scope === 'global' ? ['templates', 'defaultTemplate', 'defaultTemplateSource', 'fleet'] : ['activeProfile', 'profiles'])));

    expect(await service.listConfigs()).toEqual([{ scope: 'global', name: 'fleet' }]);
    await expect(service.setConfig('user', 'profiles', { app: null, theme: null, dashboards: [] })).rejects.toMatchObject({ status: 400 });
    await expect(service.removeItem('user', 'profiles')).rejects.toMatchObject({ status: 400 });
    expect(client.write).not.toHaveBeenCalled();
    expect(client.patch).not.toHaveBeenCalled();
  });

  it('throws what the server answered, as an HTTP error, when a configuration cannot be read', async () => {
    client.read.mockResolvedValue(failed(404, 'not-found'));

    await expect(service.getConfig('user', 'default')).rejects.toMatchObject({ status: 404 });
    await expect(service.getConfig('user', 'default')).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  it('throws what the server answered when it refuses to delete a configuration', async () => {
    client.patch.mockResolvedValue(failed(401, 'unauthorized'));

    await expect(service.removeItem('global', 'race-config')).rejects.toMatchObject({ status: 401 });
  });

  it('removeItem resolves only once the server has deleted the configuration', async () => {
    let answer: (result: ISkHttpResult<null>) => void = () => undefined;
    client.patch.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    let resolved = false;

    const done = service.removeItem('user', 'race-config').then(() => { resolved = true; });
    await Promise.resolve();
    expect(client.patch).toHaveBeenCalledWith('user', 13, [{ op: 'remove', path: '/race-config' }]);
    expect(resolved).toBe(false);

    answer(ok(null));
    await done;
    expect(resolved).toBe(true);
  });
});

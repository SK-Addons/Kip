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
    baseUrl: ReturnType<typeof signal<string | null>>;
    waitUntilReady: ReturnType<typeof vi.fn>;
    read: ReturnType<typeof vi.fn>;
    listKeys: ReturnType<typeof vi.fn>;
    write: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    client = {
      ready: signal(true),
      baseUrl: signal<string | null>('http://boat/signalk/v1/applicationData/'),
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
    service.bootstrapRemoteContext({ sharedConfigName: 'default', configFileVersion: 13, initConfig: { app: null, theme: null, dashboards: [] } });
  });

  it('replaces a part of the active configuration with one patch', () => {
    service.patchConfig('Dashboards', []);

    expect(client.patch).toHaveBeenCalledWith('user', 13, [{ op: 'replace', path: '/default/dashboards', value: [] }]);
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

  it('throws what the server answered, as an HTTP error, when a configuration cannot be read', async () => {
    client.read.mockResolvedValue(failed(404, 'not-found'));

    await expect(service.getConfig('user', 'default')).rejects.toMatchObject({ status: 404 });
    await expect(service.getConfig('user', 'default')).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  describe('D9 refused writes', () => {
    it('reports a refused write of the active configuration (Signal K answers 401)', async () => {
      let count = 0;
      service.writeRefused$.subscribe(() => count++);
      client.patch.mockResolvedValue(failed(401, 'unauthorized'));

      service.patchConfig('Dashboards', []);

      await vi.waitFor(() => expect(count).toBe(1));
    });

    it('does not report a refused deletion, which is not the active configuration', async () => {
      let count = 0;
      service.writeRefused$.subscribe(() => count++);
      client.patch.mockResolvedValue(failed(401, 'unauthorized'));

      await expect(service.removeItem('global', 'race-config')).rejects.toMatchObject({ status: 401 });
      expect(count).toBe(0);
    });
  });

  describe('D2 default configuration template', () => {
    const template = { app: { configVersion: 13 }, dashboards: [{ id: 'd-1' }], theme: { themeName: '' } };

    it('reads it from the Global scope, signed in or not', async () => {
      client.ready.set(false);
      client.read.mockResolvedValue(ok(template));

      expect(await service.getDefaultConfigTemplate(13, 13)).toEqual(template);
      expect(client.read).toHaveBeenCalledWith('global', 13, 'defaultConfigTemplate');
    });

    it('ignores a template of an older configuration version', async () => {
      client.read.mockResolvedValue(ok({ ...template, app: { configVersion: 12 } }));
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
    });

    it('answers null when there is none or it cannot be read', async () => {
      client.read.mockResolvedValue(failed(404, 'not-found'));
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
    });

    it('ignores an incomplete template', async () => {
      client.read.mockResolvedValue(ok({ app: { configVersion: 13 } }));
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
    });

    it('does not hold startup when the server never answers', async () => {
      vi.useFakeTimers();
      client.read.mockReturnValue(new Promise(() => undefined));
      const reading = service.getDefaultConfigTemplate(13, 13);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await reading).toBeNull();
      vi.useRealTimers();
    });

    it('answers null before the server is discovered', async () => {
      client.baseUrl.set(null);
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
      expect(client.read).not.toHaveBeenCalled();
    });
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

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import type { ApplicationDataApiClientService } from './application-data-api-client.service';
import { BrowserTarget, keptBrowserConfig, ReadOnlyTarget, ServerTarget } from './config-targets';

describe('config targets', () => {
  afterEach(() => localStorage.clear());

  it('S1/S2 saves the settings on the server in one patch, each with add', async () => {
    const patch = vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null });
    const target = new ServerTarget({ patch } as unknown as ApplicationDataApiClientService);

    await target.write([
      { key: 'nightModeBrightness', value: 0.3, identity: 'user:captain' },
      { key: 'themeName', value: 'night', identity: 'user:captain' },
      { key: 'widgetTitleSize', value: undefined, identity: 'user:captain' }
    ], []);

    expect(patch).toHaveBeenCalledWith('user', 13, [
      { op: 'add', path: '/default/app/nightModeBrightness', value: 0.3 },
      { op: 'add', path: '/default/theme/themeName', value: 'night' },
      { op: 'add', path: '/default/app/widgetTitleSize', value: null }
    ]);
  });

  it('S4 saves the settings in this browser, keeping what it does not change', async () => {
    localStorage.setItem('appConfig', JSON.stringify({ configVersion: 13, dataSets: [{ uuid: 'd' }] }));

    await new BrowserTarget().write([
      { key: 'autoNightMode', value: true, identity: 'none' },
      { key: 'themeName', value: 'night', identity: 'none' }
    ], []);

    expect(JSON.parse(localStorage.getItem('appConfig')!)).toEqual({ configVersion: 13, dataSets: [{ uuid: 'd' }], autoNightMode: true });
    expect(JSON.parse(localStorage.getItem('themeConfig')!)).toEqual({ themeName: 'night' });
  });

  it('S1/S2 sends the dashboards\' changes after the settings, in order, under the active configuration', async () => {
    const patch = vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null });
    const target = new ServerTarget({ patch } as unknown as ApplicationDataApiClientService);

    await target.write([{ key: 'autoNightMode', value: true, identity: 'user:captain' }], [
      { patch: [{ op: 'add', path: '/dashboards/-', value: { id: 'b' } }], dashboards: [], identity: 'user:captain' },
      { patch: [{ op: 'test', path: '/dashboards/1/id', value: 'b' }, { op: 'move', from: '/dashboards/1', path: '/dashboards/0' }], dashboards: [], identity: 'user:captain' }
    ]);

    expect(patch).toHaveBeenCalledWith('user', 13, [
      { op: 'add', path: '/default/app/autoNightMode', value: true },
      { op: 'add', path: '/default/dashboards/-', value: { id: 'b' } },
      { op: 'test', path: '/default/dashboards/1/id', value: 'b' },
      { op: 'move', from: '/default/dashboards/1', path: '/default/dashboards/0' }
    ]);
  });

  it('R4 replaces a configuration and keeps a copy of it on the server, all or nothing', async () => {
    const patch = vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null });
    const old = { app: { configVersion: 99 } };
    const fresh = { app: { configVersion: 13 }, theme: null, dashboards: [] } as unknown as IConfig;

    await new ServerTarget({ patch } as unknown as ApplicationDataApiClientService).replace(fresh, old);

    expect(patch).toHaveBeenCalledExactlyOnceWith('user', 13, [
      { op: 'add', path: expect.stringMatching(/^\/default-copy-[\dT-]+$/), value: old },
      { op: 'add', path: '/default', value: fresh }
    ]);
  });

  it('R4 keeps the copy in this browser when the configuration is there', async () => {
    const old = { app: { configVersion: 99 } };

    await new BrowserTarget().replace({ app: { configVersion: 13 }, theme: null, dashboards: [] } as unknown as IConfig, old);

    const copy = Object.keys(localStorage).find(key => key.startsWith('default-copy-'));
    expect(JSON.parse(localStorage.getItem(copy!)!)).toEqual(old);
    expect(JSON.parse(localStorage.getItem('appConfig')!)).toEqual({ configVersion: 13 });
  });

  it('keeps the configuration of this browser as it was when the new one does not fit', async () => {
    const target = new BrowserTarget();
    const config = (name: string) => ({ app: { configVersion: 13, instanceName: name }, theme: null, dashboards: [{ id: name }] }) as unknown as IConfig;
    await target.replace(config('old'));
    const before = { ...localStorage };
    const setItem = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'appConfig' && value.includes('new')) throw new Error('quota');
      setItem.call(this, key, value);
    });

    expect((await target.replace(config('new'))).ok).toBe(false);

    full.mockRestore();
    expect({ ...localStorage }).toEqual(before);
  });

  it('S4 keeps this browser\'s dashboards as they are after the last change', async () => {
    await new BrowserTarget().write([], [
      { patch: [], dashboards: [{ id: 'a' }], identity: 'none' },
      { patch: [], dashboards: [{ id: 'a' }, { id: 'b' }], identity: 'none' }
    ]);

    expect(JSON.parse(localStorage.getItem('dashboardsConfig')!)).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('S4 tells a write this browser refuses (quota exceeded, private mode)', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });

    expect(await new BrowserTarget().write([], [{ patch: [], dashboards: [], identity: 'none' }])).toMatchObject({ ok: false });
    vi.restoreAllMocks();
  });

  it.each([[13, true], [11, true], [10, false], [99, false], [undefined, false]])('C2 offers to keep this browser\'s dashboards only when KIP can use them (version %s)', (configVersion, kept) => {
    localStorage.setItem('appConfig', JSON.stringify({ configVersion }));
    localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'a', configuration: [] }]));

    expect(keptBrowserConfig() !== null).toBe(kept);
  });

  it('S5 saves nothing for read-only access', async () => {
    expect(await new ReadOnlyTarget().write()).toMatchObject({ ok: true });
    expect(localStorage.length).toBe(0);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { BrowserTarget, ReadOnlyTarget, ServerTarget } from './config-targets';

describe('config targets', () => {
  afterEach(() => localStorage.clear());

  it('S1/S2 saves the settings on the server in one patch, each with add', async () => {
    const patch = vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null });
    const target = new ServerTarget({ patch } as unknown as ApplicationDataApiClientService);

    await target.write([
      { key: 'nightModeBrightness', value: 0.3, identity: 'user:captain' },
      { key: 'themeName', value: 'night', identity: 'user:captain' },
      { key: 'widgetTitleSize', value: undefined, identity: 'user:captain' }
    ]);

    expect(patch).toHaveBeenCalledWith('user', 13, [
      { op: 'add', path: '/default/app/nightModeBrightness', value: 0.3 },
      { op: 'add', path: '/default/theme/themeName', value: 'night' },
      { op: 'add', path: '/default/app/widgetTitleSize', value: null }
    ]);
  });

  it('S4 saves the settings in this browser, keeping what it does not change', async () => {
    localStorage.setItem('appConfig', JSON.stringify({ configVersion: 13, dataSets: [{ uuid: 'd' }] }));

    await new BrowserTarget().write([
      { key: 'autoNightMode', value: true, identity: 'browser' },
      { key: 'themeName', value: 'night', identity: 'browser' }
    ]);

    expect(JSON.parse(localStorage.getItem('appConfig')!)).toEqual({ configVersion: 13, dataSets: [{ uuid: 'd' }], autoNightMode: true });
    expect(JSON.parse(localStorage.getItem('themeConfig')!)).toEqual({ themeName: 'night' });
  });

  it('S5 saves nothing for read-only access', async () => {
    expect(await new ReadOnlyTarget().write()).toMatchObject({ ok: true });
    expect(localStorage.length).toBe(0);
  });
});

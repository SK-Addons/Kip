import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISignalkPlugin } from '../interfaces/signalk-plugin-config.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { DerivedDataService } from './derived-data.service';
import { PluginConfigClientService } from './plugin-config-client.service';

const plugin = (enabled: boolean, configuration: Record<string, unknown>): ISignalkPlugin =>
  ({ id: 'derived-data', state: { enabled, configuration, enableLogging: false, enableDebug: false } }) as unknown as ISignalkPlugin;

describe('DerivedDataService', () => {
  const isAdmin = signal(true);
  const plugins = { getPlugin: vi.fn(), getPluginStates: vi.fn(), savePluginConfig: vi.fn() };
  let service: DerivedDataService;

  beforeEach(() => {
    isAdmin.set(true);
    Object.values(plugins).forEach(mock => mock.mockReset());
    TestBed.configureTestingModule({
      providers: [
        { provide: PluginConfigClientService, useValue: plugins },
        { provide: AuthenticationService, useValue: { isAdmin } }
      ]
    });
    service = TestBed.inject(DerivedDataService);
  });

  describe('for an administrator', () => {
    it.each([
      ['at the top', { sun: true }],
      ['in a group', { traffic: { cpa: true }, environment: { sun: true } }],
      ['under another name', { environment: { sunlight: true } }],
      ['named sun before one that only contains it', { sunset: false, sun: true }]
    ])('is ready when the plugin and its sun option are on: %s', async (_case, configuration) => {
      plugins.getPlugin.mockResolvedValue({ ok: true, data: plugin(true, configuration) });

      expect(await service.checkSun()).toEqual({ status: 'ready' });
    });

    it.each([
      [false, { sun: true }, true],
      [true, { sun: false }, false],
      [true, { other: true, list: [{ sun: true }] }, false],
      [false, {}, false]
    ])('says what is to turn on (plugin on: %s, configuration: %j)', async (pluginOn, configuration, sunOn) => {
      const data = plugin(pluginOn, configuration);
      plugins.getPlugin.mockResolvedValue({ ok: true, data });

      expect(await service.checkSun()).toEqual({ status: 'to-turn-on', plugin: data, pluginOn, sunOn });
    });

    it('tells a missing plugin from a server that does not answer', async () => {
      plugins.getPlugin.mockResolvedValueOnce({ ok: false, error: { reason: 'not-found', message: 'Not found' } });
      expect(await service.checkSun()).toEqual({ status: 'missing' });

      plugins.getPlugin.mockResolvedValueOnce({ ok: false, error: { reason: 'network-failure', message: 'Network error' } });
      expect(await service.checkSun()).toEqual({ status: 'failed', message: 'Network error' });
    });
  });

  it.each([
    ['ready', new Map([['derived-data', true]])],
    ['disabled', new Map([['derived-data', false]])],
    ['missing', new Map<string, boolean>()],
    ['missing', null]
  ])('D16 for a session that is not an administrator, reads only the list of plugins: %s', async (status, states) => {
    isAdmin.set(false);
    plugins.getPluginStates.mockResolvedValue(states);

    expect(await service.checkSun()).toEqual({ status });
    expect(plugins.getPlugin).not.toHaveBeenCalled();
  });

  describe('turnOnSun', () => {
    it.each([
      ['at the top', { sun: false, moon: false }, { sun: true, moon: false }],
      ['in a group', { traffic: { cpa: true }, environment: { sun: false, moon: true } }, { traffic: { cpa: true }, environment: { sun: true, moon: true } }],
      ['not there yet', { moon: true }, { moon: true, sun: true }]
    ])('turns on the plugin and its sun option, and keeps the rest: %s', async (_case, configuration, saved) => {
      const before = structuredClone(configuration);
      plugins.savePluginConfig.mockResolvedValue({ ok: true });

      expect(await service.turnOnSun(plugin(false, configuration))).toBeNull();
      expect(plugins.savePluginConfig).toHaveBeenCalledWith('derived-data', { configuration: saved, enabled: true });
      expect(configuration).toEqual(before);
    });

    it('gives the reason of a failure', async () => {
      plugins.savePluginConfig.mockResolvedValue({ ok: false, error: { reason: 'forbidden', message: 'Access forbidden' } });

      expect(await service.turnOnSun(plugin(false, {}))).toBe('Access forbidden');
    });
  });
});

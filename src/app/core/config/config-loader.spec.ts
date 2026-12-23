import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { loadFromBrowser, loadFromServer, loadReadOnly, readTemplate, startingConfig } from './config-loader';

const ok = <T>(data: T): ISkHttpResult<T> => ({ ok: true, statusCode: 200, data });
const failed = (statusCode: number): ISkHttpResult<never> => ({ ok: false, error: { reason: statusCode === 404 ? 'not-found' : 'server', statusCode, message: 'failed' } });
const template = { app: { configVersion: 13 }, dashboards: [{ id: 'd-1' }], theme: { themeName: '' } };
const mine = { app: { configVersion: 13, instanceName: 'Helm' }, dashboards: [], theme: null };

describe('config loader', () => {
  let read: ReturnType<typeof vi.fn>;
  let client: { read: ReturnType<typeof vi.fn>; waitUntilReady: ReturnType<typeof vi.fn> };
  const api = (): Parameters<typeof readTemplate>[0] => client as unknown as Parameters<typeof readTemplate>[0];
  /** Answers by file version and path, else 404. */
  const files = (answers: Record<string, ISkHttpResult<unknown>>): void => {
    read.mockImplementation((scope: string, version: number, path: string) =>
      Promise.resolve(answers[`${scope}/${version}/${path}`] ?? failed(404)));
  };

  beforeEach(() => {
    read = vi.fn();
    client = { read, waitUntilReady: vi.fn().mockResolvedValue(true) };
  });
  afterEach(() => localStorage.clear());

  describe('D2 default configuration template', () => {
    it('reads it from the Global scope, without holding startup more than 5 s', async () => {
      files({ 'global/13/defaultConfigTemplate': ok(template) });

      expect(await readTemplate(api())).toEqual(template);
      expect(read).toHaveBeenCalledWith('global', 13, 'defaultConfigTemplate', 5000);
    });

    it.each([
      ['an older configuration version', ok({ ...template, app: { configVersion: 12 } })],
      ['an incomplete template', ok({ app: { configVersion: 13 } })],
      ['none', failed(404)]
    ])('ignores %s', async (_, answer) => {
      files({ 'global/13/defaultConfigTemplate': answer });
      expect(await readTemplate(api())).toBeNull();
    });

    it('D7 starts from the template, else the blank configuration', async () => {
      files({ 'global/13/defaultConfigTemplate': ok(template) });
      expect(await startingConfig(api())).toEqual(template);

      files({});
      expect(await startingConfig(api())).toMatchObject({ dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] });
    });
  });

  describe('C2/C6 a user or device who may save', () => {
    it('reads its configuration in the current file', async () => {
      files({ 'user/13/default': ok(mine) });
      expect(await loadFromServer(api())).toEqual({ kind: 'loaded', document: mine });
    });

    it('starts with the configuration of the previous file, to upgrade it', async () => {
      const previous = { ...mine, app: { configVersion: 12 } };
      files({ 'user/11/default': ok(previous) });
      expect(await loadFromServer(api())).toEqual({ kind: 'loaded', document: previous, previousFile: true });
    });

    it('finds a first start when there is nothing', async () => {
      files({});
      expect(await loadFromServer(api())).toEqual({ kind: 'missing' });
    });

    it('R4 cannot use the configuration of KIP 2', async () => {
      files({ 'user/9/default': ok({ app: { configVersion: 10 } }) });
      expect(await loadFromServer(api())).toEqual({ kind: 'unusable', why: expect.stringContaining('too old'), document: undefined });
    });

    it('says when the configuration cannot be read', async () => {
      files({ 'user/13/default': failed(500) });
      expect(await loadFromServer(api())).toEqual({ kind: 'error', status: 500 });

      files({ 'user/13/default': { ok: false, error: { reason: 'network', message: 'timeout' } } });
      expect(await loadFromServer(api())).toEqual({ kind: 'error', status: 0 });

      // An older configuration that cannot be read now is not a first start: it must not be lost.
      files({ 'user/11/default': failed(503) });
      expect(await loadFromServer(api())).toEqual({ kind: 'error', status: 503 });

      client.waitUntilReady.mockResolvedValue(false);
      expect(await loadFromServer(api())).toEqual({ kind: 'error', status: undefined });
    });
  });

  describe('C3/C7 D1/D8 read-only access', () => {
    it('E9 finds the configuration an older KIP left, before the template', async () => {
      const older = { app: { configVersion: 12 }, dashboards: [], theme: null };
      files({ 'user/11/default': ok(older), 'global/13/defaultConfigTemplate': ok(template) });

      expect(await loadReadOnly(api())).toEqual({ kind: 'loaded', document: older, previousFile: true });
    });

    it('reads its own configuration, else the template, else the blank one', async () => {
      files({ 'user/13/default': ok(mine) });
      expect(await loadReadOnly(api())).toEqual({ kind: 'loaded', document: mine });

      files({ 'global/13/defaultConfigTemplate': ok(template) });
      expect(await loadReadOnly(api())).toEqual({ kind: 'loaded', document: template });

      files({});
      expect(await loadReadOnly(api())).toMatchObject({ kind: 'loaded', document: { dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] } });
    });
  });

  describe('C1/C4/C8 this browser', () => {
    it('C4 D2 starts a new browser without an account from the template, and keeps it', async () => {
      files({ 'global/13/defaultConfigTemplate': ok(template) });

      expect(await loadFromBrowser(api(), true)).toEqual({ kind: 'loaded', document: template });
      expect(JSON.parse(localStorage.getItem('dashboardsConfig')!)).toEqual(template.dashboards);
    });

    it('C1 starts from the blank configuration where the template cannot be read', async () => {
      const found = await loadFromBrowser(api(), false);

      expect(read).not.toHaveBeenCalled();
      expect(found).toMatchObject({ kind: 'loaded', document: { dashboards: [] } });
    });

    it('reads the configuration this browser keeps', async () => {
      localStorage.setItem('appConfig', JSON.stringify(mine.app));
      localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'd-2' }]));

      expect(await loadFromBrowser(api(), true)).toEqual({ kind: 'loaded', document: { app: mine.app, theme: null, dashboards: [{ id: 'd-2' }] } });
      expect(read).not.toHaveBeenCalled();
    });
  });
});

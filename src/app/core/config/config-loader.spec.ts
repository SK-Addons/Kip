import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { keptBrowserConfig, loadFromBrowser, loadFromServer, loadReadOnly, readDefaultTemplate, readPreviousConfigs, readPreviousNames } from './config-loader';
import { BrowserProfiles, GlobalTemplates, IBrowserReaders, IConfigReaders, readEarlierBrowserConfig, serverReaders, TClient, TReader } from './config-targets';
import { keepBrowserProfiles } from '../../../test-helpers/config.test-helper';

const ok = <T>(data: T): ISkHttpResult<T> => ({ ok: true, statusCode: 200, data });
const failed = (statusCode: number): ISkHttpResult<never> => ({ ok: false, error: { reason: statusCode === 404 ? 'not-found' : 'server', statusCode, message: 'failed' } });
const template = { app: { configVersion: 13 }, dashboards: [{ id: 'd-1' }], theme: { themeName: '' } };
const mine = { app: { configVersion: 13, instanceName: 'Helm' }, dashboards: [], theme: null };

describe('config loader', () => {
  let answers: Record<string, ISkHttpResult<unknown>>;
  let reader: { read: ReturnType<typeof vi.fn>; listKeys: ReturnType<typeof vi.fn> };
  let readers: IConfigReaders;
  /** Answers by scope, file version and path (`?` for the keys), else 404. */
  const files = (given: Record<string, ISkHttpResult<unknown>>): void => { answers = given; };

  beforeEach(() => {
    answers = {};
    const answer = (key: string) => Promise.resolve(answers[key] ?? failed(404));
    reader = {
      read: vi.fn((scope: string, version: number, path = '') => answer(`${scope}/${version}/${path}`)),
      listKeys: vi.fn((scope: string, version: number, path = '') => answer(`${scope}/${version}/${path}?`))
    };
    readers = serverReaders(reader as unknown as TReader);
  });
  afterEach(() => localStorage.clear());

  describe('D2 default template', () => {
    it('reads it from Global, without holding startup more than 5 s', async () => {
      files({ 'global/13/defaultTemplate': ok(template) });

      expect(await readDefaultTemplate(new GlobalTemplates(reader as unknown as TClient))).toEqual(template);
      expect(reader.read).toHaveBeenCalledWith('global', 13, 'defaultTemplate', 5000);
    });

    it.each([
      ['an older configuration version', ok({ ...template, app: { configVersion: 12 } })],
      ['an incomplete template', ok({ app: { configVersion: 13 } })],
      ['none', failed(404)],
      ['one that cannot be read', failed(500)]
    ])('ignores %s', async (_, answer) => {
      files({ 'global/13/defaultTemplate': answer });
      expect(await readDefaultTemplate(new GlobalTemplates(reader as unknown as TClient))).toBeNull();
    });
  });

  describe('C2/C6 a user or device who may save', () => {
    it('CF-B4 reads the profile the file says is open', async () => {
      files({ 'user/13/activeProfile': ok('p-2'), 'user/13/profiles/p-2': ok({ name: 'Race', ...mine }) });

      expect(await loadFromServer(readers)).toEqual({ kind: 'loaded', document: mine, profile: { id: 'p-2', name: 'Race' } });
    });

    it('CF-G4 opens the first profile when the open one was deleted elsewhere, or none is said', async () => {
      files({ 'user/13/activeProfile': ok('p-gone'), 'user/13/profiles?': ok(['p-1']), 'user/13/profiles/p-1': ok({ name: 'Mine', ...mine }) });
      expect(await loadFromServer(readers)).toMatchObject({ kind: 'loaded', profile: { id: 'p-1', name: 'Mine' } });

      delete answers['user/13/activeProfile'];
      expect(await loadFromServer(readers)).toMatchObject({ kind: 'loaded', profile: { id: 'p-1' } });
    });

    it('R4 gives what is no configuration as it is, with its profile, for Start fresh', async () => {
      files({ 'user/13/activeProfile': ok('p-1'), 'user/13/profiles/p-1': ok('broken') });

      expect(await loadFromServer(readers)).toMatchObject({ kind: 'loaded', document: 'broken', profile: { id: 'p-1', name: null } });
    });

    it('E9 starts with the configuration of the previous file, to upgrade it', async () => {
      const previous = { ...mine, app: { configVersion: 12 } };
      files({ 'user/11/default': ok(previous) });
      expect(await loadFromServer(readers)).toEqual({ kind: 'loaded', document: previous, previousFile: true });
    });

    it('finds a first start when there is nothing', async () => {
      files({});
      expect(await loadFromServer(readers)).toEqual({ kind: 'missing' });
    });

    it('R4 cannot use the configuration of KIP 2', async () => {
      files({ 'user/9/default': ok({ app: { configVersion: 10 } }) });
      expect(await loadFromServer(readers)).toEqual({ kind: 'unusable', why: expect.stringContaining('too old'), document: undefined });
    });

    it('says when the configuration cannot be read', async () => {
      files({ 'user/13/activeProfile': failed(500) });
      expect(await loadFromServer(readers)).toEqual({ kind: 'error', status: 500 });

      files({ 'user/13/activeProfile': ok('p-1'), 'user/13/profiles/p-1': { ok: false, error: { reason: 'network', message: 'timeout' } } });
      expect(await loadFromServer(readers)).toEqual({ kind: 'error', status: 0 });

      files({ 'user/13/profiles?': failed(503) });
      expect(await loadFromServer(readers)).toEqual({ kind: 'error', status: 503 });

      // An older configuration that cannot be read now is not a first start: it must not be lost.
      files({ 'user/11/default': failed(503) });
      expect(await loadFromServer(readers)).toEqual({ kind: 'error', status: 503 });
    });
  });

  describe('C3/C7 D1/D8 read-only access', () => {
    it('E9 finds the configuration an older KIP left, before the template', async () => {
      const older = { app: { configVersion: 12 }, dashboards: [], theme: null };
      files({ 'user/11/default': ok(older), 'global/13/defaultTemplate': ok(template) });

      expect(await loadReadOnly(readers)).toEqual({ kind: 'loaded', document: older, previousFile: true });
    });

    it('reads its own profile, else finds none: it cannot save, so no first start', async () => {
      files({ 'user/13/activeProfile': ok('p-1'), 'user/13/profiles/p-1': ok({ name: 'Mine', ...mine }) });
      expect(await loadReadOnly(readers)).toMatchObject({ kind: 'loaded', document: mine });

      files({ 'global/13/defaultTemplate': ok(template) });
      expect(await loadReadOnly(readers)).toEqual({ kind: 'missing' });
    });
  });

  describe('C1/C4/C8 this browser', () => {
    /** This browser's storage, read as the writer gives it. */
    const browser = (): IBrowserReaders => ({ profiles: new BrowserProfiles(), earlier: readEarlierBrowserConfig });

    it('reads its open profile, and writes nothing', async () => {
      keepBrowserProfiles({ activeProfile: 'p-2', profiles: { 'p-1': { name: 'a', ...mine }, 'p-2': { name: 'b', ...template } } });
      const before = { ...localStorage };

      expect(await loadFromBrowser(browser())).toEqual({ kind: 'loaded', document: template, profile: { id: 'p-2', name: 'b' } });
      expect({ ...localStorage }).toEqual(before);
    });

    it('finds a first start in a browser never used, and writes nothing', async () => {
      expect(await loadFromBrowser(browser())).toEqual({ kind: 'missing' });
      expect(localStorage.length).toBe(0);
    });

    it('E9 gives what it kept before profiles as no profile yet, and leaves it as it was', async () => {
      localStorage.setItem('appConfig', JSON.stringify(mine.app));
      localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'd-2' }]));

      expect(await loadFromBrowser(browser())).toEqual({ kind: 'loaded', document: { app: mine.app, theme: null, dashboards: [{ id: 'd-2' }] }, earlier: true });
      expect(localStorage.length).toBe(2);
    });

    it.each([[13, true], [11, true], [10, false], [99, false], [undefined, false]])('C2 offers to keep this browser\'s dashboards only when KIP can use them (version %s)', async (configVersion, kept) => {
      localStorage.setItem('appConfig', JSON.stringify({ configVersion }));
      localStorage.setItem('dashboardsConfig', JSON.stringify([{ id: 'a', configuration: [] }]));

      expect(await keptBrowserConfig(browser()) !== null).toBe(kept);
    });

    it('C2 offers nothing to keep from a profile without dashboards', async () => {
      keepBrowserProfiles({ activeProfile: 'p-1', profiles: { 'p-1': { name: 'a', ...mine } } });

      expect(await keptBrowserConfig(browser())).toBeNull();
    });
  });

  describe('CF-U1 the file of KIP 3 and 4', () => {
    it('reads the configurations of the user, or of Global, all or the ones asked for', async () => {
      files({
        'user/11/?': ok(['default', 'race']), 'user/11/default': ok(mine), 'user/11/race': ok(template),
        'global/11/?': ok(['club']), 'global/11/club': ok(template)
      });

      expect(await readPreviousConfigs(readers.older, 'user')).toEqual(ok([{ name: 'default', config: mine }, { name: 'race', config: template }]));
      expect(await readPreviousConfigs(readers.older, 'user', ['race'])).toEqual(ok([{ name: 'race', config: template }]));
      expect(await readPreviousNames(readers.older, 'global')).toEqual(ok(['club']));
    });

    it('finds none in a missing file, and fails when one cannot be read', async () => {
      expect(await readPreviousConfigs(readers.older, 'global')).toEqual(ok([]));

      files({ 'user/11/?': ok(['default']), 'user/11/default': failed(500) });
      expect(await readPreviousConfigs(readers.older, 'user')).toMatchObject({ ok: false });
    });
  });
});

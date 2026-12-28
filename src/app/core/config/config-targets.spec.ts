import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import { keepBrowserProfiles } from '../../../test-helpers/config.test-helper';
import type { INamedConfig, IProfilesFile } from './config-entries';
import {
  BrowserProfiles, GlobalTemplates, readBrowserProfiles, readEarlierBrowserConfig, ReadOnlyProfiles, serverReaders, ServerProfiles, TClient
} from './config-targets';

const OK = { ok: true, statusCode: 200, data: null };
const at = (id: string) => ({ collection: 'profiles' as const, id });

function fakeClient(reads: Record<string, unknown> = {}, keys: Record<string, string[]> = {}) {
  const answer = (found: unknown) => found === undefined
    ? { ok: false, error: { reason: 'not-found', statusCode: 404, message: 'nothing there' } }
    : { ok: true, statusCode: 200, data: found };
  return {
    read: vi.fn((_scope: string, _version: number, path = '') => Promise.resolve(answer(reads[path]))),
    listKeys: vi.fn((_scope: string, _version: number, path = '') => Promise.resolve(answer(keys[path]))),
    write: vi.fn().mockResolvedValue(OK),
    patch: vi.fn().mockResolvedValue(OK)
  };
}
const asClient = (client: ReturnType<typeof fakeClient>) => client as unknown as TClient;

const config = (instanceName: string): IConfig => ({ app: { configVersion: 13, instanceName }, theme: null, dashboards: [] }) as unknown as IConfig;
const entry = (name: string): INamedConfig => ({ name, ...config(name) });
const keptProfiles = (): IProfilesFile => readBrowserProfiles()!;

describe('config targets', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('on the server', () => {
    it('S1/S2 saves the open profile\'s settings in one patch, each with add', async () => {
      const client = fakeClient();

      await new ServerProfiles(asClient(client)).write([
        { key: 'nightModeBrightness', value: 0.3, identity: 'user:captain', location: at('p-1') },
        { key: 'themeName', value: 'night', identity: 'user:captain', location: at('p-1') },
        { key: 'widgetTitleSize', value: undefined, identity: 'user:captain', location: at('p-1') }
      ], []);

      expect(client.patch).toHaveBeenCalledWith('user', 13, [
        { op: 'add', path: '/profiles/p-1/app/nightModeBrightness', value: 0.3 },
        { op: 'add', path: '/profiles/p-1/theme/themeName', value: 'night' },
        { op: 'add', path: '/profiles/p-1/app/widgetTitleSize', value: null }
      ]);
    });

    it('S1/S2 sends the dashboards\' changes after the settings, in order, under their profile', async () => {
      const client = fakeClient();

      await new ServerProfiles(asClient(client)).write([{ key: 'autoNightMode', value: true, identity: 'user:captain', location: at('p-1') }], [
        { patch: [{ op: 'add', path: '/dashboards/-', value: { id: 'b' } }], dashboards: [], identity: 'user:captain', location: at('p-1') },
        { patch: [{ op: 'test', path: '/dashboards/1/id', value: 'b' }, { op: 'move', from: '/dashboards/1', path: '/dashboards/0' }], dashboards: [], identity: 'user:captain', location: at('p-1') }
      ]);

      expect(client.patch).toHaveBeenCalledWith('user', 13, [
        { op: 'add', path: '/profiles/p-1/app/autoNightMode', value: true },
        { op: 'add', path: '/profiles/p-1/dashboards/-', value: { id: 'b' } },
        { op: 'test', path: '/profiles/p-1/dashboards/1/id', value: 'b' },
        { op: 'move', from: '/profiles/p-1/dashboards/1', path: '/profiles/p-1/dashboards/0' }
      ]);
    });

    it('lists the profiles by id with their names; a name that is no text is none, a missing file is no profile', async () => {
      const client = fakeClient({ 'profiles/p-1/name': 'Race', 'profiles/p-2/name': 7 }, { profiles: ['p-1', 'p-2'] });

      expect(await new ServerProfiles(asClient(client)).list()).toMatchObject({ ok: true, data: [{ id: 'p-1', name: 'Race' }, { id: 'p-2', name: null }] });
      expect(await new ServerProfiles(asClient(fakeClient())).list()).toMatchObject({ ok: true, data: [] });
    });

    it('reads which profile is open: none when the file says none, or something that is no id', async () => {
      expect(await new ServerProfiles(asClient(fakeClient({ activeProfile: 'p-1' }))).readOpenId()).toMatchObject({ ok: true, data: 'p-1' });
      expect(await new ServerProfiles(asClient(fakeClient())).readOpenId()).toMatchObject({ ok: true, data: null });
      expect(await new ServerProfiles(asClient(fakeClient({ activeProfile: { id: 'p-1' } }))).readOpenId()).toMatchObject({ ok: true, data: null });
    });

    it('CF-B1 saves a whole profile at its own path, which leaves the others as they are', async () => {
      const client = fakeClient();

      await new ServerProfiles(asClient(client)).save('p-2', entry('Race'));

      expect(client.write).toHaveBeenCalledExactlyOnceWith('user', 13, 'profiles/p-2', entry('Race'));
      expect(client.patch).not.toHaveBeenCalled();
    });

    it('CF-B4 saves a profile at its own path, which makes the file when it is missing, then opens it; one not saved is not opened', async () => {
      const client = fakeClient();
      const profiles = new ServerProfiles(asClient(client));

      await profiles.saveOpen('p-2', entry('Race'));
      expect(client.write).toHaveBeenCalledWith('user', 13, 'profiles/p-2', entry('Race'));
      expect(client.patch).toHaveBeenCalledExactlyOnceWith('user', 13, [{ op: 'add', path: '/activeProfile', value: 'p-2' }]);

      client.patch.mockClear();
      client.write.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'down' } });
      expect(await profiles.saveOpen('p-3', entry('Cruise'))).toMatchObject({ ok: false });
      expect(client.patch).not.toHaveBeenCalled();
    });

    it('CF-G7 replaces all the profiles and opens the new one in one patch, also in a file not there yet', async () => {
      const client = fakeClient();

      await new ServerProfiles(asClient(client)).replaceAll([['p-9', entry('My profile')]], 'p-9');

      expect(client.patch).toHaveBeenCalledExactlyOnceWith('user', 13, [
        { op: 'add', path: '/profiles', value: { 'p-9': entry('My profile') } },
        { op: 'add', path: '/activeProfile', value: 'p-9' }
      ]);
    });

    it('CF-P1 tells the writer what the server\'s answer to a save of changes means', async () => {
      const client = fakeClient();
      const profiles = new ServerProfiles(asClient(client));
      const change = [{ key: 'autoNightMode' as const, value: true, identity: 'user:captain', location: at('p-1') }];
      const answer = (statusCode: number | undefined, reason: string, message = 'failed') => client.patch.mockResolvedValueOnce({ ok: false, error: { reason, statusCode, message } });

      expect(await profiles.write(change, [])).toEqual({ kind: 'saved' });
      answer(409, 'server');
      expect(await profiles.write(change, [])).toMatchObject({ kind: 'conflict' });
      answer(500, 'server', 'Patch test failed');
      expect(await profiles.write(change, [])).toMatchObject({ kind: 'conflict' });
      answer(503, 'server');
      expect(await profiles.write(change, [])).toMatchObject({ kind: 'retry' });
      answer(undefined, 'network');
      expect(await profiles.write(change, [])).toMatchObject({ kind: 'retry' });
      answer(401, 'unauthorized');
      expect(await profiles.write(change, [])).toMatchObject({ kind: 'refused' });
      answer(undefined, 'cancelled');
      expect(await profiles.write(change, [])).toMatchObject({ kind: 'cancelled' });
    });

    it('CF-B2/CF-B3 renames a profile with add, which gives a name to one kept without, and deletes one', async () => {
      const client = fakeClient();
      const profiles = new ServerProfiles(asClient(client));

      await profiles.rename('p-1', 'Race');
      await profiles.remove('p-1');

      expect(client.patch.mock.calls).toEqual([
        ['user', 13, [{ op: 'add', path: '/profiles/p-1/name', value: 'Race' }]],
        ['user', 13, [{ op: 'remove', path: '/profiles/p-1' }]]
      ]);
    });

    it('S5 saves nothing for read-only access: changes last until KIP reloads, the other writes are refused', async () => {
      const client = fakeClient();
      const profiles = new ReadOnlyProfiles(asClient(client));

      expect(await profiles.write()).toEqual({ kind: 'saved' });
      for (const refused of [profiles.save('p-1', entry('a')), profiles.saveOpen('p-1', entry('a')), profiles.rename('p-1', 'b'), profiles.remove('p-1'), profiles.open('p-1'), profiles.replaceAll([['p-1', entry('a')]], 'p-1')]) {
        expect(await refused).toMatchObject({ ok: false, error: { reason: 'forbidden' } });
      }
      expect(client.write).not.toHaveBeenCalled();
      expect(client.patch).not.toHaveBeenCalled();
    });

    it('S3 keeps the templates in Global\'s file', async () => {
      const client = fakeClient({}, { templates: ['t-1'] });
      const templates = new GlobalTemplates(asClient(client));

      await templates.save('t-1', entry('Club'));
      await templates.list();

      expect(client.write).toHaveBeenCalledWith('global', 13, 'templates/t-1', entry('Club'));
      expect(client.read).toHaveBeenCalledWith('global', 13, 'templates/t-1/name', expect.any(Number));
    });

    it('D2 reads the default template within the wait asked for; none is no error', async () => {
      const client = fakeClient({ defaultTemplate: config('club') });

      expect(await new GlobalTemplates(asClient(client)).readDefault(5000)).toMatchObject({ ok: true, data: config('club') });
      expect(client.read).toHaveBeenCalledWith('global', 13, 'defaultTemplate', 5000);
      expect(await new GlobalTemplates(asClient(fakeClient())).readDefault()).toMatchObject({ ok: true, data: null });
    });

    it('CF-A4 sets the default template and its source in one patch, and removes both whether they are there or not', async () => {
      const client = fakeClient();
      const templates = new GlobalTemplates(asClient(client));

      await templates.setDefault(config('club'), 't-1');
      await templates.removeDefault();

      expect(client.patch.mock.calls).toEqual([
        ['global', 13, [{ op: 'add', path: '/defaultTemplate', value: config('club') }, { op: 'add', path: '/defaultTemplateSource', value: 't-1' }]],
        ['global', 13, [
          { op: 'add', path: '/defaultTemplate', value: null }, { op: 'remove', path: '/defaultTemplate' },
          { op: 'add', path: '/defaultTemplateSource', value: null }, { op: 'remove', path: '/defaultTemplateSource' }
        ]]
      ]);
    });

    it('R4 reads with a reader of its own for a look without a session, and writes nothing', async () => {
      const reader = fakeClient({ activeProfile: 'p-1' });
      const readers = serverReaders(asClient(reader));

      expect(await readers.profiles.readOpenId()).toMatchObject({ ok: true, data: 'p-1' });
      expect(readers.older).toBe(asClient(reader));
    });
  });

  describe('in this browser', () => {
    const keep = keepBrowserProfiles;

    it('S4 saves the settings into their profile, keeping what it does not change', async () => {
      keep({ activeProfile: 'p-1', profiles: { 'p-1': { ...entry('a'), app: { configVersion: 13, dataSets: [{ uuid: 'd' }] } } as unknown as INamedConfig, 'p-2': entry('b') } });

      await new BrowserProfiles().write([
        { key: 'autoNightMode', value: true, identity: 'none', location: at('p-1') },
        { key: 'themeName', value: 'night', identity: 'none', location: at('p-1') }
      ], []);

      expect(keptProfiles().profiles!['p-1']).toMatchObject({ app: { configVersion: 13, dataSets: [{ uuid: 'd' }], autoNightMode: true }, theme: { themeName: 'night' } });
      expect(keptProfiles().profiles!['p-2']).toEqual(entry('b'));
    });

    it('S4 keeps this browser\'s dashboards as they are after the last change', async () => {
      keep({ profiles: { 'p-1': entry('a') } });

      await new BrowserProfiles().write([], [
        { patch: [], dashboards: [{ id: 'a' }], identity: 'none', location: at('p-1') },
        { patch: [], dashboards: [{ id: 'a' }, { id: 'b' }], identity: 'none', location: at('p-1') }
      ] as never);

      expect(keptProfiles().profiles!['p-1'].dashboards).toEqual([{ id: 'a' }, { id: 'b' }]);
    });

    it('CF-B4 keeps the dashboards of each profile a batch changed', async () => {
      keep({ profiles: { 'p-1': entry('a'), 'p-2': entry('b') } });

      await new BrowserProfiles().write([], [
        { patch: [], dashboards: [{ id: 'a1' }], identity: 'none', location: at('p-1') },
        { patch: [], dashboards: [{ id: 'b1' }], identity: 'none', location: at('p-2') }
      ] as never);

      expect(keptProfiles().profiles!['p-1'].dashboards).toEqual([{ id: 'a1' }]);
      expect(keptProfiles().profiles!['p-2'].dashboards).toEqual([{ id: 'b1' }]);
    });

    it('CF-G4 does not bring back a profile deleted in another tab: it is a conflict, which reads them again', async () => {
      keep({ profiles: { 'p-2': entry('b') } });
      const profiles = new BrowserProfiles();

      expect(await profiles.write([{ key: 'autoNightMode', value: true, identity: 'none', location: at('p-1') }], [])).toMatchObject({ kind: 'conflict' });
      expect(await profiles.open('p-1')).toMatchObject({ ok: false, error: { statusCode: 404 } });
      expect(keptProfiles()).toEqual({ profiles: { 'p-2': entry('b') } });
    });

    it('S4 keeps each profile under a key of its own: a change rewrites that profile only', async () => {
      keep({ activeProfile: 'p-1', profiles: { 'p-1': entry('a'), 'p-2': entry('b') } });
      const setItem = vi.spyOn(Storage.prototype, 'setItem');

      await new BrowserProfiles().write([{ key: 'autoNightMode', value: true, identity: 'none', location: at('p-1') }], []);

      expect(setItem.mock.calls.map(([key]) => key)).toEqual(['kipProfile:p-1']);
    });

    it('S4 refuses, instead of failing, when this browser blocks its storage', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });

      expect(await new BrowserProfiles().saveOpen('p-1', entry('a'))).toMatchObject({ ok: false });
    });

    it('reads and writes nothing once the session is over', async () => {
      keep({ profiles: { 'p-1': entry('a') } });
      const before = { ...localStorage };
      const profiles = new BrowserProfiles(() => true);

      expect(await profiles.list()).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
      expect(await profiles.saveOpen('p-2', entry('b'))).toMatchObject({ ok: false, error: { reason: 'cancelled' } });
      expect(await profiles.write([], [])).toMatchObject({ kind: 'cancelled' });
      expect({ ...localStorage }).toEqual(before);
    });

    it('S4 tells a write this browser refuses (quota exceeded, private mode), and changes nothing', async () => {
      keep({ profiles: { 'p-1': entry('a') } });
      const before = { ...localStorage };
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });

      expect(await new BrowserProfiles().saveOpen('p-2', entry('b'))).toMatchObject({ ok: false });
      expect({ ...localStorage }).toEqual(before);
    });

    it('CF-B1/CF-B4/CF-G7 saves, opens, renames, deletes and replaces the profiles', async () => {
      const profiles = new BrowserProfiles();

      await profiles.saveOpen('p-1', entry('a'));
      await profiles.save('p-2', entry('b'));
      expect(keptProfiles()).toEqual({ activeProfile: 'p-1', profiles: { 'p-1': entry('a'), 'p-2': entry('b') } });
      expect(await profiles.list()).toMatchObject({ data: [{ id: 'p-1', name: 'a' }, { id: 'p-2', name: 'b' }] });

      await profiles.rename('p-2', 'Race');
      await profiles.open('p-2');
      await profiles.remove('p-1');
      expect(keptProfiles()).toEqual({ activeProfile: 'p-2', profiles: { 'p-2': { ...entry('b'), name: 'Race' } } });
      expect(await profiles.readOpenId()).toMatchObject({ data: 'p-2' });

      await profiles.replaceAll([['p-9', entry('My profile')]], 'p-9');
      expect(keptProfiles()).toEqual({ activeProfile: 'p-9', profiles: { 'p-9': entry('My profile') } });
    });

    it.each([['not JSON', '{'], ['no profiles', '{"activeProfile":"p-1"}'], ['profiles that are a list', '{"profiles":[]}']])('reads no profiles from a key that holds %s', (_case, value) => {
      localStorage.setItem('kipProfiles', value);

      expect(readBrowserProfiles()).toBeNull();
    });

    it('E9 reads what this browser kept before profiles, and leaves it as it was', () => {
      expect(readEarlierBrowserConfig()).toBeNull();
      localStorage.setItem('appConfig', JSON.stringify({ configVersion: 12 }));
      localStorage.setItem('themeConfig', JSON.stringify({ themeName: 'night' }));
      localStorage.setItem('dashboardsConfig', '"broken"');

      expect(readEarlierBrowserConfig()).toEqual({ app: { configVersion: 12 }, theme: { themeName: 'night' }, dashboards: [] });
      expect(localStorage.length).toBe(3);
    });
  });
});

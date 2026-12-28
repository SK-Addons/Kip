import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ConfigService } from './config.service';
import { ConfigWriterService } from './config-writer.service';
import { DEFAULT_SETTINGS } from './config-settings';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import type { IAppConfig } from '../interfaces/app-settings.interfaces';
import { ToastService } from '../ui/toast.service';
import { configAccessFor, IConfigAccess } from './config-access';
import { BrowserProfiles, GlobalTemplates, readEarlierBrowserConfig, serverReaders, TClient, TReader } from './config-targets';
import { keepBrowserProfiles } from '../../../test-helpers/config.test-helper';

const OK = { ok: true, statusCode: 200, data: null };
const MINE = { id: 'p-1', name: 'Mine' };
const AT_MINE = { collection: 'profiles', id: 'p-1' };

describe('ConfigService', () => {
  let config: InstanceType<typeof ConfigService>;
  let writer: {
    setActive: ReturnType<typeof vi.fn>; queue: ReturnType<typeof vi.fn>; queueDashboards: ReturnType<typeof vi.fn>; discard: ReturnType<typeof vi.fn>;
    waitUntilReady: ReturnType<typeof vi.fn>; saveOpen: ReturnType<typeof vi.fn>; replaceAll: ReturnType<typeof vi.fn>;
  };
  /** What the server holds, by scope, file version and path, else 404. */
  let files: Record<string, unknown>;
  const conflicts = signal(0);
  const conflictedEntries = signal<{ collection: string; id: string }[]>([AT_MINE]);
  let access: ReturnType<typeof signal<IConfigAccess>>;
  let toastShow: ReturnType<typeof vi.fn>;
  const identity = signal('user:captain');
  const session = signal(sessionOf('user', { name: 'captain', level: 'readwrite' }));

  beforeEach(() => {
    conflicts.set(0);
    conflictedEntries.set([AT_MINE]);
    files = {};
    const answer = (key: string): Promise<ISkHttpResult<unknown>> => Promise.resolve(key in files
      ? { ok: true, statusCode: 200, data: files[key] }
      : { ok: false, error: { reason: 'not-found', statusCode: 404, message: '' } });
    const reader = {
      read: (scope: string, version: number, path = '') => answer(`${scope}/${version}/${path}`),
      listKeys: (scope: string, version: number, path = '') => answer(`${scope}/${version}/${path}?`)
    } as unknown as TReader;
    writer = {
      setActive: vi.fn(), queue: vi.fn(), queueDashboards: vi.fn(), discard: vi.fn(), waitUntilReady: vi.fn().mockResolvedValue(true),
      saveOpen: vi.fn().mockResolvedValue(OK), replaceAll: vi.fn().mockResolvedValue(OK)
    };
    access = signal(configAccessFor(session()));
    toastShow = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity, session } },
        {
          provide: ConfigWriterService, useValue: {
            ...writer, access, conflicts, conflictedEntries,
            readers: () => serverReaders(reader),
            templates: () => new GlobalTemplates(reader as unknown as TClient),
            browserReaders: () => ({ profiles: new BrowserProfiles(), earlier: readEarlierBrowserConfig }),
            profiles: () => ({ list: () => Promise.resolve({ ok: true, statusCode: 200, data: [] }), saveOpen: writer.saveOpen, replaceAll: writer.replaceAll })
          }
        },
        { provide: ToastService, useValue: { show: toastShow } }
      ]
    });
    config = TestBed.inject(ConfigService);
  });
  afterEach(() => localStorage.clear());

  /** The server holds this profile, open. */
  const serverHas = (document: unknown): void => {
    files = { 'user/13/activeProfile': 'p-1', 'user/13/profiles/p-1': { name: 'Mine', ...document as object } };
  };

  const app = (extra: Partial<IAppConfig> = {}): IAppConfig => ({ configVersion: 13, ...extra } as IAppConfig);

  it('waits for a configuration, and saves nothing before', () => {
    expect(config.status()).toBe('loading');
    expect(config.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('takes a current configuration, with the defaults for what it lacks, and starts saving', () => {
    config.load({ app: app({ splitShellSide: 'right' }), theme: { themeName: 'night' }, dashboards: [] });

    expect(config.status()).toBe('ready');
    expect(config.settings.splitShellSide()).toBe('right');
    expect(config.settings.themeName()).toBe('night');
    expect(config.settings.splitShellWidth()).toBe(DEFAULT_SETTINGS.splitShellWidth);
    expect(writer.setActive).toHaveBeenLastCalledWith(true);
    expect(writer.queue).not.toHaveBeenCalled();
  });

  it('starts a configuration without settings with the defaults', () => {
    config.load({ app: null, theme: null, dashboards: [] });

    expect(config.status()).toBe('ready');
    expect(config.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('holds an older configuration until its upgrade, without saving', () => {
    config.load({ app: app({ configVersion: 12 }), theme: null, dashboards: [] });

    expect(config.status()).toBe('upgrade-required');
    expect(writer.setActive).toHaveBeenLastCalledWith(false);
  });

  it('applies a change at once and saves only the settings that really change, for the identity and profile it loaded for', () => {
    config.load({ app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] }, MINE);
    identity.set('user:skipper');

    config.setSettings({ splitShellSide: 'right', autoNightMode: true, splitShellWidth: 5 });

    expect(config.settings.autoNightMode()).toBe(true);
    expect(config.settings.splitShellWidth()).toBe(0.9);
    expect(writer.queue).toHaveBeenCalledExactlyOnceWith([
      { key: 'autoNightMode', value: true, identity: 'user:captain', location: AT_MINE },
      { key: 'splitShellWidth', value: 0.9, identity: 'user:captain', location: AT_MINE }
    ]);
  });

  it('saves nothing of a configuration that is no profile: a read-only visit, an older one waiting for its upgrade', () => {
    config.load({ app: app(), theme: null, dashboards: [{ id: 'a', configuration: [] }] });

    config.setSettings({ autoNightMode: true });
    config.removeDashboard('a');

    expect(config.settings.autoNightMode()).toBe(true);
    expect(writer.queue).not.toHaveBeenCalled();
    expect(writer.queueDashboards).not.toHaveBeenCalled();
  });

  it('C1 gives a configuration read before the session is known the identity found later', () => {
    session.set(sessionOf('unknown'));
    identity.set('none');
    config.load({ app: app(), theme: null, dashboards: [] }, MINE);

    session.set(sessionOf('open'));
    identity.set('open');
    config.setSettings({ autoNightMode: true });

    expect(writer.queue).toHaveBeenCalledWith([{ key: 'autoNightMode', value: true, identity: 'open', location: AT_MINE }]);
    session.set(sessionOf('user', { name: 'captain', level: 'readwrite' }));
    identity.set('user:captain');
  });

  it('saves nothing when nothing changes', () => {
    config.load({ app: app(), theme: null, dashboards: [] });

    config.setSettings({ autoNightMode: DEFAULT_SETTINGS.autoNightMode });

    expect(writer.queue).not.toHaveBeenCalled();
  });

  it('keeps the path check choice until KIP reloads, without saving it', () => {
    config.setDisablePathValidation(true);

    expect(config.disablePathValidation()).toBe(true);
    expect(writer.queue).not.toHaveBeenCalled();
  });

  it('C2/C6 loads the open profile on the server, and takes it', async () => {
    serverHas({ app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] });

    expect(await config.loadForSession()).toMatchObject({ kind: 'loaded', profile: MINE });
    expect(config.status()).toBe('ready');
    expect(config.profile()).toEqual(MINE);
    expect(config.settings.splitShellSide()).toBe('right');
    expect(writer.saveOpen).not.toHaveBeenCalled();
  });

  it('says the server cannot be reached before it reads', async () => {
    writer.waitUntilReady.mockResolvedValue(false);

    expect(await config.loadForSession()).toEqual({ kind: 'error', status: undefined });
  });

  describe('C1/C4/C8 this browser', () => {
    beforeEach(() => {
      session.set(sessionOf('anonymous'));
      access.set(configAccessFor(session()));
    });
    afterEach(() => session.set(sessionOf('user', { name: 'captain', level: 'readwrite' })));

    it('loads its open profile, and takes it', async () => {
      keepBrowserProfiles({ activeProfile: 'p-1', profiles: { 'p-1': { name: 'Mine', app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] } } });

      expect(await config.loadForSession()).toMatchObject({ kind: 'loaded', profile: MINE });
      expect(config.settings.splitShellSide()).toBe('right');
      expect(writer.saveOpen).not.toHaveBeenCalled();
    });

    it('C4 D2 starts a browser never used from the template, as "My profile"', async () => {
      files = { 'global/13/defaultTemplate': { app: app({ splitShellSide: 'right' }), theme: null, dashboards: [{ id: 'club', configuration: [] }] } };

      expect(await config.loadForSession()).toMatchObject({ kind: 'loaded', profile: { name: 'My profile' } });

      const [id, saved] = writer.saveOpen.mock.calls[0];
      expect(id).toMatch(/^p-/);
      expect(saved).toMatchObject({ name: 'My profile', app: { splitShellSide: 'right' } });
      expect(config.profile()).toEqual({ id, name: 'My profile' });
      expect(config.settings.splitShellSide()).toBe('right');
    });

    it('C1 starts from the blank configuration where the template cannot be read', async () => {
      session.set(sessionOf('open'));
      access.set(configAccessFor(session()));
      files = { 'global/13/defaultTemplate': { app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] } };

      await config.loadForSession();

      expect(writer.saveOpen.mock.calls[0][1]).toMatchObject({ name: 'My profile', dashboards: [] });
      expect(config.settings.splitShellSide()).toBe(DEFAULT_SETTINGS.splitShellSide);
    });

    it('E9 keeps what it kept before profiles as "My profile"; one of an older version waits for its upgrade', async () => {
      localStorage.setItem('appConfig', JSON.stringify(app({ splitShellSide: 'right' })));

      expect(await config.loadForSession()).toMatchObject({ kind: 'loaded', profile: { name: 'My profile' } });
      expect(writer.saveOpen.mock.calls[0][1]).toMatchObject({ name: 'My profile', app: { splitShellSide: 'right' } });

      writer.saveOpen.mockClear();
      localStorage.setItem('appConfig', JSON.stringify(app({ configVersion: 12 })));
      expect(await config.loadForSession()).toMatchObject({ kind: 'loaded', earlier: true });
      expect(config.status()).toBe('upgrade-required');
      expect(config.profile()).toBeNull();
      expect(writer.saveOpen).not.toHaveBeenCalled();
    });
  });

  it('replaces the open profile\'s whole configuration through the writer, then shows it without reloading KIP', async () => {
    config.load({ app: app({ splitShellSide: 'left' }), theme: null, dashboards: [{ id: 'old', configuration: [] }] }, MINE);
    const restored = { app: app({ splitShellSide: 'right' }), theme: { themeName: 'light-theme' }, dashboards: [{ id: 'restored', configuration: [] }] };

    expect(await config.replaceDocument(restored)).toBe(true);
    expect(writer.saveOpen).toHaveBeenCalledWith('p-1', { name: 'Mine', ...restored });
    expect(config.profile()).toEqual(MINE);
    expect(config.settings.splitShellSide()).toBe('right');
    expect(config.dashboards().map(({ id }) => id)).toEqual(['restored']);
    expect(config.replaced()).toBe(1);
    expect(config.currentDocument()).toMatchObject({ app: { splitShellSide: 'right', configVersion: 13 }, theme: { themeName: 'light-theme' }, dashboards: restored.dashboards });
  });

  it('keeps what it shows when the new configuration is not saved', async () => {
    config.load({ app: app({ splitShellSide: 'left' }), theme: null, dashboards: [] }, MINE);
    writer.saveOpen.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'down' } });

    expect(await config.replaceDocument({ app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] })).toBe(false);
    expect(config.settings.splitShellSide()).toBe('left');
    expect(config.replaced()).toBe(0);
  });

  it('C1 CF-G7 starts this browser fresh from the blank configuration, with its dashboard, as "My profile" alone', async () => {
    access.set(configAccessFor(sessionOf('anonymous')));
    files = { 'global/13/defaultTemplate': { app: app(), theme: null, dashboards: [{ id: 'club', configuration: [] }] } };
    config.load({ app: app(), theme: null, dashboards: [] }, MINE);

    expect(await config.startFresh()).toBe(true);

    const [[[id, fresh]], openId] = writer.replaceAll.mock.calls[0];
    expect(openId).toBe(id);
    expect(fresh).toMatchObject({ name: 'My profile', dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] });
    expect(config.profile()).toEqual({ id, name: 'My profile' });
  });

  it('C4 starts a browser without an account fresh from the default template, as its first start does', async () => {
    session.set(sessionOf('anonymous'));
    access.set(configAccessFor(session()));
    files = { 'global/13/defaultTemplate': { app: app(), theme: null, dashboards: [{ id: 'club', configuration: [] }] } };

    expect(await config.startFresh()).toBe(true);

    expect(writer.replaceAll.mock.calls[0][0][0][1]).toMatchObject({ dashboards: [{ id: 'club' }] });
    session.set(sessionOf('user', { name: 'captain', level: 'readwrite' }));
  });

  it('C2/C6 keeps this browser\'s dashboards as the first profile, with ids of their own', async () => {
    const kept = { app: app(), theme: null, dashboards: [{ id: 'kept', configuration: [] }] };

    expect(await config.keepBrowserConfig(kept)).toBe(true);

    expect(writer.saveOpen.mock.calls[0][1]).toMatchObject({ name: 'My profile' });
    expect(writer.saveOpen.mock.calls[0][1].dashboards[0].id).not.toBe('kept');
  });

  it('CF-G7 D7 starts fresh on the server from the default template', async () => {
    files = { 'global/13/defaultTemplate': { app: app(), theme: null, dashboards: [{ id: 'club', configuration: [] }] } };

    expect(await config.startFresh()).toBe(true);

    expect(writer.replaceAll.mock.calls[0][0][0][1]).toMatchObject({ dashboards: [{ id: 'club' }] });
  });

  it('resets the open profile to the starting configuration, and leaves the other profiles', async () => {
    files = { 'global/13/defaultTemplate': { app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] } };
    config.load({ app: app(), theme: null, dashboards: [] }, MINE);

    expect(await config.resetConfiguration()).toBe(true);

    expect(writer.saveOpen).toHaveBeenCalledWith('p-1', expect.objectContaining({ name: 'Mine', app: expect.objectContaining({ splitShellSide: 'right' }) }));
    expect(writer.replaceAll).not.toHaveBeenCalled();
  });

  it('E9 an upgraded configuration that is no profile yet becomes "My profile"', async () => {
    config.load({ app: app({ configVersion: 12 }), theme: null, dashboards: [] });

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(true);

    expect(writer.saveOpen).toHaveBeenCalledWith(expect.stringMatching(/^p-/), expect.objectContaining({ name: 'My profile' }));
  });

  it('loads the demo configuration', async () => {
    expect(await config.loadDemo()).toBe(true);
    expect(config.dashboards().length).toBeGreaterThan(1);
  });

  it('refuses what is not a whole configuration, and says so', async () => {
    expect(await config.replaceDocument({ dashboards: [] } as never)).toBe(false);
    expect(writer.saveOpen).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('not a KIP configuration'), 0, false, 'problem');
  });

  it('R4 leaves alone a configuration of a newer KIP: nothing is shown nor saved from it', async () => {
    serverHas({ app: { configVersion: 99 }, theme: null, dashboards: [{ id: 'newer', configuration: [] }] });

    expect(await config.loadForSession()).toMatchObject({
      kind: 'unusable', why: expect.stringContaining('newer, unsupported version'), document: { app: { configVersion: 99 } }, profile: MINE
    });

    expect(config.status()).toBe('loading');
    expect(config.dashboards().map(({ id }) => id)).not.toContain('newer');
    expect(writer.setActive).toHaveBeenLastCalledWith(false);
  });

  it('R4 starts fresh in place of what it cannot use: the profiles are replaced, nothing is kept', async () => {
    expect(await config.startFresh(true)).toBe(true);

    expect(writer.replaceAll).toHaveBeenCalledOnce();
    expect(writer.replaceAll.mock.calls[0][0]).toHaveLength(1);
    expect(writer.replaceAll.mock.calls[0][0][0][1]).toMatchObject({ dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] });
  });

  it('R4 refuses to restore a configuration it cannot use, such as the copy it kept of one', async () => {
    expect(await config.replaceDocument({ app: { ...app(), configVersion: 99 }, theme: null, dashboards: [] })).toBe(false);

    expect(writer.saveOpen).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('newer, unsupported version'), 0, false, 'problem');
  });

  it.each([11, 12])('R4 takes an older configuration KIP can upgrade (version %i): it is saved, then waits for its upgrade', async configVersion => {
    expect(await config.replaceDocument({ app: { ...app(), configVersion }, theme: null, dashboards: [{ id: 'older', configuration: [] }] })).toBe(true);

    expect(writer.saveOpen).toHaveBeenCalledOnce();
    expect(config.status()).toBe('upgrade-required');
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('R4 shows a fresh configuration for a read-only visit, and saves nothing', async () => {
    await config.visitFresh();

    expect(config.dashboards().map(({ name }) => name)).toEqual(['Dashboard 1']);
    expect(config.profile()).toBeNull();
    expect(writer.saveOpen).not.toHaveBeenCalled();
  });

  it('R1 keeps quiet about a first configuration that is not saved: the startup tries again, and tells', async () => {
    writer.replaceAll.mockResolvedValue({ ok: false, error: { reason: 'server', statusCode: 500, message: 'disk full' } });

    expect(await config.startFresh(true)).toBe(false);

    expect(toastShow).not.toHaveBeenCalled();
  });

  it('says why a replace was not saved', async () => {
    config.load({ app: app(), theme: null, dashboards: [] }, MINE);
    writer.saveOpen.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'timeout' } });

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Configuration not saved: timeout', 0, false, 'problem');
  });

  it('C3/C7 D8 shows a read-only account without a profile the starting configuration, and saves nothing', async () => {
    access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));
    files = { 'global/13/defaultTemplate': { app: app({ splitShellSide: 'right' }), theme: null, dashboards: [] } };

    expect(await config.loadForSession()).toMatchObject({ kind: 'loaded' });

    expect(config.settings.splitShellSide()).toBe('right');
    expect(config.dashboards().map(({ name }) => name)).toEqual(['Dashboard 1']);
    expect(config.profile()).toBeNull();
    expect(writer.saveOpen).not.toHaveBeenCalled();
  });

  it('C3 refuses to replace a read-only configuration, and says so', async () => {
    access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(false);
    expect(await config.startFresh()).toBe(false);
    expect(writer.saveOpen).not.toHaveBeenCalled();
    expect(writer.replaceAll).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith('Read-only access cannot save a configuration on the server.', 0, false, 'problem');
  });

  describe('dashboards', () => {
    const dashboard = (id: string) => ({ id, name: id, configuration: [] });
    const sent = () => writer.queueDashboards.mock.calls.map(([operation]) => operation);

    it('shows a blank dashboard for a file without any, and writes nothing at load', () => {
      config.load({ app: app(), theme: null, dashboards: [] });

      expect(config.dashboards()).toEqual([expect.objectContaining({ name: 'Dashboard 1' })]);
      expect(writer.queueDashboards).not.toHaveBeenCalled();
    });

    it('writes the whole list with the first change of a blank dashboard the file does not have, then single changes', () => {
      // An add tests the whole list: sent again after a lost answer, it fails instead of adding twice.
      config.load({ app: app(), theme: null, dashboards: [] }, MINE);
      const blank = config.dashboards()[0];

      config.updateDashboard(blank.id, { name: 'Helm' });
      config.addDashboard(dashboard('b'));

      const renamed = [{ ...blank, name: 'Helm' }];
      expect(sent()).toEqual([
        // The file's list was empty: it is tested so, then written whole.
        { patch: [{ op: 'test', path: '/dashboards', value: [] }, { op: 'add', path: '/dashboards', value: renamed }], dashboards: renamed, identity: 'user:captain', location: AT_MINE },
        {
          patch: [{ op: 'test', path: '/dashboards', value: renamed }, { op: 'add', path: '/dashboards/-', value: dashboard('b') }],
          dashboards: config.dashboards(), identity: 'user:captain', location: AT_MINE
        }
      ]);
    });

    it('applies each change at once, and saves it by position with a test of the dashboard\'s id', () => {
      config.load({ app: app(), theme: null, dashboards: [dashboard('a'), dashboard('b')] }, MINE);

      config.moveDashboard('b', 0);
      config.saveLayout('a', [{ id: 'w' }]);
      config.removeDashboard('b');

      expect(config.dashboards()).toEqual([{ ...dashboard('a'), configuration: [{ id: 'w' }] }]);
      expect(sent().map(({ patch }) => patch)).toEqual([
        [{ op: 'test', path: '/dashboards/1/id', value: 'b' }, { op: 'move', from: '/dashboards/1', path: '/dashboards/0' }],
        [{ op: 'test', path: '/dashboards/1/id', value: 'a' }, { op: 'add', path: '/dashboards/1/configuration', value: [{ id: 'w' }] }],
        [{ op: 'test', path: '/dashboards/0/id', value: 'b' }, { op: 'remove', path: '/dashboards/0' }]
      ]);
    });

    it('saves nothing when a dashboard\'s widgets or options do not change', () => {
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] }, MINE);

      config.saveLayout('a', []);
      config.updateDashboard('a', { name: 'a' });

      expect(writer.queueDashboards).not.toHaveBeenCalled();
    });

    it('reads the configuration again after a conflict, and says why', async () => {
      serverHas({ app: app(), theme: null, dashboards: [dashboard('elsewhere')] });
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] }, MINE);

      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(config.dashboards()).toEqual([dashboard('elsewhere')]));
      expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('changed on another device'), 0, false, 'issue');
    });

    it('CF-P1 goes on with the open profile when another profile met the conflict, and says its changes are not saved', async () => {
      serverHas({ app: app(), theme: null, dashboards: [dashboard('elsewhere')] });
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] }, MINE);
      conflictedEntries.set([{ collection: 'profiles', id: 'p-2' }]);

      conflicts.set(1);
      TestBed.tick();
      await Promise.resolve();

      expect(config.dashboards()).toEqual([dashboard('a')]);
      expect(toastShow).toHaveBeenCalledExactlyOnceWith('A profile changed on another device: your last changes to it are not saved.', 0, false, 'issue');
    });

    it('R4 saves nothing more once a newer KIP took the configuration over on another device', async () => {
      serverHas({ app: { configVersion: 99 }, theme: null, dashboards: [] });
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] }, MINE);

      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('no longer saved'), 0, false, 'problem'));
      expect(writer.setActive).toHaveBeenLastCalledWith(false);
      expect(config.dashboards()).toEqual([dashboard('a')]);
    });

    it('keeps what it shows, and saves again, when the configuration cannot be read after a conflict', async () => {
      writer.waitUntilReady.mockResolvedValue(false);
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] }, MINE);

      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('could not be read again'), 0, false, 'problem'));
      expect(config.status()).toBe('ready');
      expect(writer.setActive).toHaveBeenLastCalledWith(true);
      expect(config.dashboards()).toEqual([dashboard('a')]);
    });
  });
});

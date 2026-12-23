import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationService } from '../session/authentication.service';
import { ConfigService } from './config.service';
import { ConfigWriterService } from './config-writer.service';
import { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { DEFAULT_SETTINGS } from './config-settings';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import type { IAppConfig } from '../interfaces/app-settings.interfaces';
import { ToastService } from '../services/toast.service';
import { configAccessFor, IConfigAccess } from './config-access';

describe('ConfigService', () => {
  let config: InstanceType<typeof ConfigService>;
  let writer: { setActive: ReturnType<typeof vi.fn>; queue: ReturnType<typeof vi.fn>; queueDashboards: ReturnType<typeof vi.fn>; discard: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> };
  const conflicts = signal(0);
  let access: ReturnType<typeof signal<IConfigAccess>>;
  let toastShow: ReturnType<typeof vi.fn>;
  const identity = signal('user:captain');
  const session = signal(sessionOf('user', { name: 'captain', level: 'readwrite' }));

  beforeEach(() => {
    conflicts.set(0);
    writer = { setActive: vi.fn(), queue: vi.fn(), queueDashboards: vi.fn(), discard: vi.fn(), replace: vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null }) };
    access = signal(configAccessFor(session()));
    toastShow = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity, session } },
        { provide: ApplicationDataApiClientService, useValue: { read: vi.fn(), waitUntilReady: vi.fn() } },
        { provide: ConfigWriterService, useValue: { ...writer, access, conflicts, pendingWrites: signal(0), lastError: signal(null) } },
        { provide: ToastService, useValue: { show: toastShow } }
      ]
    });
    config = TestBed.inject(ConfigService);
  });

  const app = (extra: Partial<IAppConfig> = {}): IAppConfig => ({ configVersion: 13, ...extra } as IAppConfig);

  it('waits for a configuration, and saves nothing before', () => {
    expect(config.status()).toBe('loading');
    expect(config.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('takes a current configuration, with the defaults for what it lacks, and starts saving', () => {
    config.load({ app: app({ instanceName: 'Helm' }), theme: { themeName: 'night' }, dashboards: [] });

    expect(config.status()).toBe('ready');
    expect(config.settings.instanceName()).toBe('Helm');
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

  it('applies a change at once and saves only the settings that really change, for the identity it loaded for', () => {
    config.load({ app: app({ instanceName: 'Helm' }), theme: null, dashboards: [] });
    identity.set('user:skipper');

    config.setSettings({ instanceName: 'Helm', autoNightMode: true, splitShellWidth: 5 });

    expect(config.settings.autoNightMode()).toBe(true);
    expect(config.settings.splitShellWidth()).toBe(0.9);
    expect(writer.queue).toHaveBeenCalledExactlyOnceWith([
      { key: 'autoNightMode', value: true, identity: 'user:captain' },
      { key: 'splitShellWidth', value: 0.9, identity: 'user:captain' }
    ]);
  });

  it('C1 gives a configuration read before the session is known the identity found later', () => {
    session.set(sessionOf('unknown'));
    identity.set('none');
    config.load({ app: app(), theme: null, dashboards: [] });

    session.set(sessionOf('open'));
    identity.set('open');
    config.setSettings({ autoNightMode: true });

    expect(writer.queue).toHaveBeenCalledWith([{ key: 'autoNightMode', value: true, identity: 'open' }]);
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

  it('C1/C4 loads this browser\'s configuration for a session without an account, and takes it', async () => {
    access.set(configAccessFor(sessionOf('anonymous')));
    localStorage.setItem('appConfig', JSON.stringify(app({ instanceName: 'Browser' })));

    const found = await config.loadForSession();

    expect(found.kind).toBe('loaded');
    expect(config.status()).toBe('ready');
    expect(config.settings.instanceName()).toBe('Browser');
    localStorage.clear();
  });

  it('replaces the whole configuration through the writer, then shows it without reloading KIP', async () => {
    config.load({ app: app({ instanceName: 'Before' }), theme: null, dashboards: [{ id: 'old', configuration: [] }] });
    const restored = { app: app({ instanceName: 'Helm' }), theme: { themeName: 'light-theme' }, dashboards: [{ id: 'restored', configuration: [] }] };

    expect(await config.replaceDocument(restored)).toBe(true);
    expect(writer.replace).toHaveBeenCalledWith(restored, undefined);
    expect(config.settings.instanceName()).toBe('Helm');
    expect(config.dashboards().map(({ id }) => id)).toEqual(['restored']);
    expect(config.replaced()).toBe(1);
    expect(config.currentDocument()).toMatchObject({ app: { instanceName: 'Helm', configVersion: 13 }, theme: { themeName: 'light-theme' }, dashboards: restored.dashboards });
  });

  it('keeps what it shows when the new configuration is not saved', async () => {
    config.load({ app: app({ instanceName: 'Before' }), theme: null, dashboards: [] });
    writer.replace.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'down' } });

    expect(await config.replaceDocument({ app: app({ instanceName: 'Helm' }), theme: null, dashboards: [] })).toBe(false);
    expect(config.settings.instanceName()).toBe('Before');
    expect(config.replaced()).toBe(0);
  });

  it('C1 starts this browser again from the blank configuration, with its dashboard', async () => {
    access.set(configAccessFor(sessionOf('anonymous')));

    expect(await config.resetConfiguration()).toBe(true);
    expect(writer.replace).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] }), undefined);
  });

  it('loads the demo configuration', async () => {
    expect(await config.loadDemo()).toBe(true);
    expect(config.dashboards().length).toBeGreaterThan(1);
  });

  it('refuses what is not a whole configuration, and says so', async () => {
    expect(await config.replaceDocument({ dashboards: [] } as never)).toBe(false);
    expect(writer.replace).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('not a KIP configuration'), 0, false, 'problem');
  });

  it('R4 leaves alone a configuration of a newer KIP: nothing is shown nor saved from it', async () => {
    const read = TestBed.inject(ApplicationDataApiClientService).read as ReturnType<typeof vi.fn>;
    vi.mocked(TestBed.inject(ApplicationDataApiClientService).waitUntilReady).mockResolvedValue(true);
    read.mockResolvedValue({ ok: true, statusCode: 200, data: { app: { configVersion: 99 }, theme: null, dashboards: [{ id: 'newer', configuration: [] }] } });

    expect(await config.loadForSession()).toMatchObject({
      kind: 'unusable', why: expect.stringContaining('newer, unsupported version'), document: { app: { configVersion: 99 } }
    });

    expect(config.status()).toBe('loading');
    expect(config.dashboards().map(({ id }) => id)).not.toContain('newer');
    expect(writer.setActive).toHaveBeenLastCalledWith(false);
  });

  it('R4 starts fresh in place of what it cannot use, handed over to keep a copy', async () => {
    vi.mocked(TestBed.inject(ApplicationDataApiClientService).read).mockResolvedValue({ ok: false, error: { reason: 'not-found', statusCode: 404, message: '' } });
    const newer = { app: { configVersion: 99 } };

    expect(await config.resetConfiguration(true, newer)).toBe(true);

    expect(writer.replace).toHaveBeenCalledWith(expect.objectContaining({ dashboards: [expect.objectContaining({ name: 'Dashboard 1' })] }), newer);
  });

  it('R4 refuses to restore a configuration it cannot use, such as the copy it kept of one', async () => {
    expect(await config.replaceDocument({ app: { ...app(), configVersion: 99 }, theme: null, dashboards: [] })).toBe(false);

    expect(writer.replace).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('newer, unsupported version'), 0, false, 'problem');
  });

  it.each([11, 12])('R4 takes an older configuration KIP can upgrade (version %i): it is saved, then waits for its upgrade', async configVersion => {
    expect(await config.replaceDocument({ app: { ...app(), configVersion }, theme: null, dashboards: [{ id: 'older', configuration: [] }] })).toBe(true);

    expect(writer.replace).toHaveBeenCalledOnce();
    expect(config.status()).toBe('upgrade-required');
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('R4 shows a fresh configuration for a read-only visit, and saves nothing', async () => {
    vi.mocked(TestBed.inject(ApplicationDataApiClientService).read).mockResolvedValue({ ok: false, error: { reason: 'not-found', statusCode: 404, message: '' } });

    await config.visitFresh();

    expect(config.dashboards().map(({ name }) => name)).toEqual(['Dashboard 1']);
    expect(writer.replace).not.toHaveBeenCalled();
  });

  it('R1 keeps quiet about a first configuration that is not saved: the startup tries again, and tells', async () => {
    writer.replace.mockResolvedValue({ ok: false, error: { reason: 'server', statusCode: 500, message: 'disk full' } });
    vi.mocked(TestBed.inject(ApplicationDataApiClientService).read).mockResolvedValue({ ok: false, error: { reason: 'not-found', statusCode: 404, message: '' } });

    expect(await config.resetConfiguration(true)).toBe(false);

    expect(toastShow).not.toHaveBeenCalled();
  });

  it('says why a replace was not saved', async () => {
    writer.replace.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'timeout' } });

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Configuration not saved: timeout', 0, false, 'problem');
  });

  it('C3 refuses to replace a read-only configuration, and says so', async () => {
    access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(false);
    expect(writer.replace).not.toHaveBeenCalled();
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
      config.load({ app: app(), theme: null, dashboards: [] });
      const blank = config.dashboards()[0];

      config.updateDashboard(blank.id, { name: 'Helm' });
      config.addDashboard(dashboard('b'));

      const renamed = [{ ...blank, name: 'Helm' }];
      expect(sent()).toEqual([
        // The file's list was empty: it is tested so, then written whole.
        { patch: [{ op: 'test', path: '/dashboards', value: [] }, { op: 'add', path: '/dashboards', value: renamed }], dashboards: renamed, identity: 'user:captain' },
        {
          patch: [{ op: 'test', path: '/dashboards', value: renamed }, { op: 'add', path: '/dashboards/-', value: dashboard('b') }],
          dashboards: config.dashboards(), identity: 'user:captain'
        }
      ]);
    });

    it('applies each change at once, and saves it by position with a test of the dashboard\'s id', () => {
      config.load({ app: app(), theme: null, dashboards: [dashboard('a'), dashboard('b')] });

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
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] });

      config.saveLayout('a', []);
      config.updateDashboard('a', { name: 'a' });

      expect(writer.queueDashboards).not.toHaveBeenCalled();
    });

    it('reads the configuration again after a conflict, and says why', async () => {
      const read = TestBed.inject(ApplicationDataApiClientService).read as ReturnType<typeof vi.fn>;
      vi.mocked(TestBed.inject(ApplicationDataApiClientService).waitUntilReady).mockResolvedValue(true);
      read.mockResolvedValue({ ok: true, statusCode: 200, data: { app: app(), theme: null, dashboards: [dashboard('elsewhere')] } });
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] });

      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(config.dashboards()).toEqual([dashboard('elsewhere')]));
      expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('changed on another device'), 0, false, 'issue');
    });

    it('R4 saves nothing more once a newer KIP took the configuration over on another device', async () => {
      vi.mocked(TestBed.inject(ApplicationDataApiClientService).waitUntilReady).mockResolvedValue(true);
      vi.mocked(TestBed.inject(ApplicationDataApiClientService).read).mockResolvedValue({ ok: true, statusCode: 200, data: { app: { configVersion: 99 }, theme: null, dashboards: [] } });
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] });

      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('no longer saved'), 0, false, 'problem'));
      expect(writer.setActive).toHaveBeenLastCalledWith(false);
      expect(config.dashboards()).toEqual([dashboard('a')]);
    });

    it('keeps what it shows, and saves again, when the configuration cannot be read after a conflict', async () => {
      vi.mocked(TestBed.inject(ApplicationDataApiClientService).waitUntilReady).mockResolvedValue(false);
      config.load({ app: app(), theme: null, dashboards: [dashboard('a')] });

      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('could not be read again'), 0, false, 'problem'));
      expect(config.status()).toBe('ready');
      expect(writer.setActive).toHaveBeenLastCalledWith(true);
      expect(config.dashboards()).toEqual([dashboard('a')]);
    });
  });
});

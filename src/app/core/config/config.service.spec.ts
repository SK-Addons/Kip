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
  let writer: { setActive: ReturnType<typeof vi.fn>; queue: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> };
  let access: ReturnType<typeof signal<IConfigAccess>>;
  let toastShow: ReturnType<typeof vi.fn>;
  const identity = signal('user:captain');
  const session = signal(sessionOf('user', { name: 'captain', level: 'readwrite' }));

  beforeEach(() => {
    writer = { setActive: vi.fn(), queue: vi.fn(), replace: vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null }) };
    access = signal(configAccessFor(session()));
    toastShow = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity, session } },
        { provide: ApplicationDataApiClientService, useValue: { read: vi.fn(), waitUntilReady: vi.fn() } },
        { provide: ConfigWriterService, useValue: { ...writer, access, pendingWrites: signal(0), lastError: signal(null) } },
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

  it('replaces the whole configuration through the writer', async () => {
    const demo = { app: app(), theme: null, dashboards: [] };

    expect(await config.replaceDocument(demo)).toBe(true);
    expect(writer.replace).toHaveBeenCalledWith(demo);
  });

  it('refuses what is not a whole configuration, and says so', async () => {
    expect(await config.replaceDocument({ dashboards: [] } as never)).toBe(false);
    expect(writer.replace).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('not a KIP configuration'), 0, false, 'issue');
  });

  it('says why a replace was not saved', async () => {
    writer.replace.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'timeout' } });

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Configuration not saved: timeout', 0, false, 'issue');
  });

  it('C3 refuses to replace a read-only configuration, and says so', async () => {
    access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));

    expect(await config.replaceDocument({ app: app(), theme: null, dashboards: [] })).toBe(false);
    expect(writer.replace).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith('Read-only access cannot save a configuration on the server.', 0, false, 'issue');
  });
});

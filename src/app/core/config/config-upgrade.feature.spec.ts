import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ToastService } from '../ui/toast.service';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { ConfigService } from './config.service';
import { ConfigWriterService } from './config-writer.service';
import { configAccessFor, IConfigAccess } from './config-access';
import type { IEntryRef, INamedConfig } from './config-entries';

const OK = { ok: true as const, statusCode: 200, data: null };
const GONE: ISkHttpResult<never> = { ok: false, error: { reason: 'not-found', statusCode: 404, message: 'gone' } };

const v12Widget = (id: string, selector = 'widget-host2') => ({
  id, x: 1, y: 2, w: 3, h: 4, selector,
  input: { widgetProperties: { uuid: id, type: 'widget-numeric', config: { displayName: id } } }
});
const v13Widget = (id: string, component = 'widget-host2') => ({
  id, x: 1, y: 2, w: 3, h: 4, component,
  props: { widgetProperties: { uuid: id, type: 'widget-numeric', config: { title: id } } }
});
const v12Config = (name = 'Main') => ({
  app: { configVersion: 12, instanceName: 'Helm', isRemoteControl: true },
  theme: { themeName: '' },
  dashboards: [{
    id: 'd-0',
    name,
    configuration: [v12Widget('w-1'), { ...v12Widget('g-1', 'group-widget'), subGridOpts: { column: 4, children: [v12Widget('child-1')] } }]
  }]
}) as unknown as IConfig;
const v13Config = (name = 'Main') => ({
  app: { configVersion: 13 },
  theme: { themeName: '' },
  dashboards: [{
    id: 'd-0',
    name,
    configuration: [v13Widget('w-1'), { ...v13Widget('g-1', 'group-widget'), subGridOpts: { column: 4, children: [v13Widget('child-1')] } }]
  }]
}) as unknown as IConfig;

/** A collection kept in memory. */
class Memory {
  public readonly entries = new Map<string, INamedConfig>();
  public list = vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: [...this.entries].map(([id, { name }]): IEntryRef => ({ id, name })) }));
  public read = vi.fn((id: string) => Promise.resolve(this.entries.has(id) ? { ok: true as const, statusCode: 200, data: this.entries.get(id)! } : GONE));
  public save = vi.fn((id: string, entry: INamedConfig) => { this.entries.set(id, entry); return Promise.resolve(OK); });
}

class Profiles extends Memory {
  public openId: string | null = null;
  public readOpenId = vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: this.openId }));
  public open = vi.fn((id: string) => { this.openId = id; return Promise.resolve(OK); });
  public saveOpen = vi.fn(async (id: string, entry: INamedConfig) => { await this.save(id, entry); return this.open(id); });
  public replaceAll = vi.fn((entries: [string, INamedConfig][], openId: string): Promise<ISkHttpResult<unknown>> => {
    this.entries.clear();
    for (const [id, entry] of entries) this.entries.set(id, entry);
    this.openId = openId;
    return Promise.resolve(OK);
  });
}

class Templates extends Memory {
  public readDefault = vi.fn(() => Promise.resolve(OK));
  public readDefaultSource = vi.fn(() => Promise.resolve(OK));
}

describe('ConfigService upgrade from KIP 3 and 4 (CF-U1)', () => {
  let config: InstanceType<typeof ConfigService>;
  let profiles: Profiles;
  let templates: Templates;
  /** The file of KIP 3 and 4: scope -> name -> configuration. */
  let older: Record<string, Record<string, unknown>>;
  let access: ReturnType<typeof signal<IConfigAccess>>;
  let log: ReturnType<typeof vi.fn<(message: string) => void>>;
  const admin = sessionOf('user', { name: 'skipper', level: 'admin' });
  const open = () => profiles.entries.get(profiles.openId!)!;

  beforeEach(() => {
    profiles = new Profiles();
    templates = new Templates();
    older = { user: {}, global: {} };
    log = vi.fn<(message: string) => void>();
    access = signal(configAccessFor(admin));
    const answer = (data: unknown): Promise<ISkHttpResult<unknown>> => Promise.resolve(data === undefined ? GONE : { ok: true, statusCode: 200, data: structuredClone(data) });
    const reader = {
      read: (scope: string, _version: number, name: string) => answer(older[scope]?.[name]),
      listKeys: (scope: string) => answer(Object.keys(older[scope] ?? {}))
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity: signal('user:skipper'), session: signal(admin) } },
        { provide: ToastService, useValue: { error: vi.fn() } },
        {
          provide: ConfigWriterService, useValue: {
            access, conflicts: signal(0), setActive: vi.fn(), queue: vi.fn(), queueDashboards: vi.fn(), discard: vi.fn(),
            flushNow: vi.fn().mockResolvedValue(undefined), waitUntilReady: vi.fn().mockResolvedValue(true),
            profiles: () => profiles, templates: () => templates,
            readers: () => ({ profiles, templates: { readDefault: () => Promise.resolve(OK) }, older: reader }),
            browserReaders: () => ({ profiles, earlier: () => null })
          }
        }
      ]
    });
    config = TestBed.inject(ConfigService);
  });
  afterEach(() => localStorage.clear());

  describe('the user\'s or device\'s configurations', () => {
    beforeEach(() => config.load(v12Config(), null));

    it('makes every configuration of the older file a profile, the one in use "My profile", which opens', async () => {
      older['user'] = { race: v12Config('Race'), default: v12Config(), old: { app: { configVersion: 5 }, dashboards: [] } };

      expect(await config.upgradeOwn(log)).toEqual({ outcome: 'ok', inUse: v12Config() });

      expect([...profiles.entries.values()].map(({ name }) => name)).toEqual(['My profile', 'race']);
      expect(open()).toEqual({ name: 'My profile', ...v13Config() });
      expect(config.profile()).toEqual({ id: profiles.openId, name: 'My profile' });
      expect(config.status()).toBe('ready');
      expect(log).toHaveBeenCalledWith(expect.stringContaining('old: version 5 cannot be upgraded'));
      expect(older['user']['default']).toEqual(v12Config());
    });

    it('reduces a KIP 4.8 device selection to one id per device, in groups too', async () => {
      const kip4 = v12Config() as unknown as { dashboards: { configuration: unknown[] }[] };
      const charger = (widget: ReturnType<typeof v12Widget>) => {
        widget.input.widgetProperties.config = {
          displayName: 'Chargers',
          charger: {
            trackedDevices: [{ id: 'mppt1' }, { id: 'mppt1' }],
            groups: [{ id: 'g', name: 'All', memberIds: ['mppt1||Renogy Rover', 'mppt1||default'], connectionMode: 'parallel' }]
          }
        } as never;
        return widget;
      };
      kip4.dashboards[0].configuration = [charger(v12Widget('w-1')), { ...v12Widget('g-1', 'group-widget'), subGridOpts: { column: 4, children: [charger(v12Widget('child-1'))] } }];
      older['user'] = { default: kip4 };

      await config.upgradeOwn(log);

      const [w1, group] = open().dashboards[0].configuration as unknown as { props: { widgetProperties: { config: { charger: unknown } } }; subGridOpts: { children: { props: { widgetProperties: { config: { charger: unknown } } } }[] } }[];
      const expected = { trackedDevices: [{ id: 'mppt1' }], groups: [{ id: 'g', name: 'All', memberIds: ['mppt1'], connectionMode: 'parallel' }] };
      expect(w1.props.widgetProperties.config.charger).toEqual(expected);
      expect(group.subGridOpts.children[0].props.widgetProperties.config.charger).toEqual(expected);
    });

    it('takes a version 11 configuration to the current version', async () => {
      const kip3 = v12Config() as unknown as { app: { configVersion: number }; dashboards: { configuration: unknown[] }[] };
      kip3.app.configVersion = 11;
      kip3.dashboards[0].configuration = [v12Widget('w-1', 'widget-numeric')];
      older['user'] = { default: kip3 };

      await config.upgradeOwn(log);

      // The 11 -> 12 step doubles the grid.
      expect(open().dashboards[0].configuration).toEqual([{ ...v13Widget('w-1'), x: 2, y: 4, w: 6, h: 8 }]);
    });

    it('takes the profiles another device of the same account upgraded first', async () => {
      older['user'] = { default: v12Config() };
      profiles.entries.set('p-1', { name: 'My profile', ...v13Config('Elsewhere') });
      profiles.openId = 'p-1';

      expect(await config.upgradeOwn(log)).toEqual({ outcome: 'ok', inUse: null });

      expect(profiles.replaceAll).not.toHaveBeenCalled();
      expect(config.dashboards()[0].name).toBe('Elsewhere');
    });

    it('changes nothing when the profiles cannot be saved', async () => {
      older['user'] = { default: v12Config() };
      profiles.replaceAll.mockResolvedValue({ ok: false, error: { reason: 'network', message: 'down' } });

      expect(await config.upgradeOwn(log)).toMatchObject({ outcome: 'failed' });
      expect(config.status()).toBe('upgrade-required');
    });

    it('upgrades a profile of an older version where it is', async () => {
      config.load(v12Config(), { id: 'p-7', name: 'Race' });

      expect(await config.upgradeOwn(log)).toEqual({ outcome: 'ok', inUse: v12Config() });

      expect(profiles.saveOpen).toHaveBeenCalledWith('p-7', { name: 'Race', ...v13Config() });
      expect(config.status()).toBe('ready');
    });

    it('E9 makes "My profile" of what this browser kept, and leaves its keys as they were', async () => {
      access.set(configAccessFor(sessionOf('anonymous')));
      localStorage.setItem('appConfig', JSON.stringify(v12Config().app));

      expect(await config.upgradeOwn(log)).toEqual({ outcome: 'ok', inUse: v12Config() });

      expect([...profiles.entries.values()]).toEqual([{ name: 'My profile', ...v13Config() }]);
      expect(Object.keys(localStorage)).toEqual(['appConfig']);
    });

    it('E9 takes the profiles another tab of this browser made meanwhile, instead of replacing them', async () => {
      access.set(configAccessFor(sessionOf('anonymous')));
      profiles.entries.set('p-1', { name: 'Race', ...v13Config('Race') });
      profiles.openId = 'p-1';

      expect(await config.upgradeOwn(log)).toEqual({ outcome: 'ok', inUse: null });

      expect(profiles.replaceAll).not.toHaveBeenCalled();
      expect(config.dashboards()[0].name).toBe('Race');
    });

    it('R4 saves nothing KIP would refuse at its next start', async () => {
      older['user'] = { default: { ...v12Config(), dashboards: [null] } };

      expect(await config.upgradeOwn(log)).toMatchObject({ outcome: 'not-found' });

      expect(profiles.replaceAll).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(expect.stringContaining('default could not be upgraded'));
    });

    it('refuses for read-only access', async () => {
      access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));

      expect(await config.upgradeOwn(log)).toEqual({ outcome: 'refused', inUse: null });
    });
  });

  describe('Global\'s configurations, for an admin', () => {
    beforeEach(() => {
      older['global'] = { shared: v12Config('Shared'), club: v12Config('Club') };
      templates.entries.set('t-1', { name: 'Club', ...v13Config('Club') });
    });

    it('makes templates of those not made yet, under their names, and nothing twice', async () => {
      expect(await config.templatesToUpgrade()).toEqual(['shared']);

      expect(await config.upgradeTemplates(log)).toBe('ok');
      expect(await config.upgradeTemplates(log)).toBe('ok');

      expect([...templates.entries.values()].map(({ name }) => name)).toEqual(['Club', 'shared']);
      expect([...templates.entries.values()][1]).toEqual({ name: 'shared', ...v13Config('Shared') });
      expect(await config.templatesToUpgrade()).toEqual([]);
      expect(names(config.templates())).toEqual(['Club', 'shared']);
    });

    it('gives a name free of the templates already there', async () => {
      older['global'] = { club: v12Config('club'), Club: v12Config('Club') };
      templates.entries.clear();
      templates.entries.set('t-2', { name: 'Club 2', ...v13Config() });

      await config.upgradeTemplates(log);

      expect([...templates.entries.values()].map(({ name }) => name)).toEqual(['Club 2', 'club', 'Club 3']);
    });

    it('waits for Global to be read before it says there is nothing to make', async () => {
      templates.list.mockResolvedValueOnce({ ok: false, error: { reason: 'network', message: 'down' } } as never);

      expect(await config.templatesToUpgrade()).toBeNull();
    });

    it('leaves them to an admin', async () => {
      access.set(configAccessFor(sessionOf('user', { name: 'crew', level: 'readwrite' })));

      expect(await config.templatesToUpgrade()).toEqual([]);
      expect(await config.upgradeTemplates(log)).toBe('refused');
      expect(templates.save).not.toHaveBeenCalled();
    });
  });

  const names = (list: IEntryRef[] | null) => list?.map(({ name }) => name);
});

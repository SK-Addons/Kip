import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import { AuthenticationService } from '../session/authentication.service';
import { ToastService } from '../ui/toast.service';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { ConfigService } from './config.service';
import { ConfigWriterService } from './config-writer.service';
import { configAccessFor, IConfigAccess } from './config-access';
import { configOf, type IEntryRef, type INamedConfig } from './config-entries';

const GONE: ISkHttpResult<never> = { ok: false, error: { reason: 'not-found', statusCode: 404, message: 'gone' } };
const DOWN: ISkHttpResult<never> = { ok: false, error: { reason: 'network', message: 'down' } };

const doc = (instanceName: string, version = 13): IConfig => ({
  app: { configVersion: version, splitShellSide: instanceName },
  theme: null,
  dashboards: [{ id: `d-${instanceName}`, configuration: [{ id: `w-${instanceName}`, props: { widgetProperties: { uuid: `w-${instanceName}` } } }] }]
}) as unknown as IConfig;
const entry = (name: string, version = 13): INamedConfig => ({ name, ...doc(name, version) });

/** A collection kept in memory, as the storage keeps it. */
class Memory {
  public readonly entries = new Map<string, INamedConfig>();
  public failing: ISkHttpResult<never> | null = null;
  public list = vi.fn(() => this.answer(() => [...this.entries].map(([id, { name }]): IEntryRef => ({ id, name }))));
  public read = vi.fn((id: string) => this.answer(() => this.entries.get(id), true));
  public save = vi.fn((id: string, kept: INamedConfig) => this.answer(() => { this.entries.set(id, kept); return null; }));
  public rename = vi.fn((id: string, name: string) => this.answer(() => this.entries.has(id) ? (this.entries.set(id, { ...this.entries.get(id)!, name }), null) : undefined, true));
  public remove = vi.fn((id: string) => this.answer(() => this.entries.delete(id) ? null : undefined, true));

  protected answer<T>(run: () => T | undefined, missingIsGone = false): Promise<ISkHttpResult<T>> {
    if (this.failing) return Promise.resolve(this.failing);
    const data = run();
    return Promise.resolve(data === undefined && missingIsGone ? GONE : { ok: true, statusCode: 200, data: data as T });
  }
}

class Profiles extends Memory {
  public openId: string | null = null;
  public readOpenId = vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: this.openId }));
  public open = vi.fn((id: string) => this.answer(() => { this.openId = id; return null; }));
  public saveOpen = vi.fn(async (id: string, kept: INamedConfig) => { await this.save(id, kept); return this.open(id); });
  public replaceAll = vi.fn();
}

class Templates extends Memory {
  public defaultConfig: IConfig | null = null;
  public sourceId: string | null = null;
  public readDefault = vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: this.defaultConfig }));
  public readDefaultSource = vi.fn(() => Promise.resolve({ ok: true as const, statusCode: 200, data: this.sourceId }));
  public setDefault = vi.fn((kept: IConfig, id: string) => this.answer(() => { this.defaultConfig = kept; this.sourceId = id; return null; }));
  public removeDefault = vi.fn(() => this.answer(() => { this.defaultConfig = null; this.sourceId = null; return null; }));
}

describe('ConfigService profiles and templates', () => {
  let config: InstanceType<typeof ConfigService>;
  let profiles: Profiles;
  let templates: Templates;
  let access: ReturnType<typeof signal<IConfigAccess>>;
  let flushNow: ReturnType<typeof vi.fn>;
  let discard: ReturnType<typeof vi.fn>;
  let queue: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  const conflicts = signal(0);
  const conflictedEntries = signal<{ collection: string; id: string }[]>([]);
  const names = (list: IEntryRef[] | null) => list?.map(({ name }) => name);

  beforeEach(async () => {
    profiles = new Profiles();
    templates = new Templates();
    flushNow = vi.fn().mockResolvedValue(undefined);
    discard = vi.fn();
    queue = vi.fn();
    toastShow = vi.fn();
    conflicts.set(0);
    access = signal(configAccessFor(sessionOf('user', { name: 'skipper', level: 'admin' })));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity: signal('user:skipper'), session: signal(sessionOf('user', { name: 'skipper', level: 'admin' })) } },
        { provide: ToastService, useValue: { show: toastShow } },
        {
          provide: ConfigWriterService, useValue: {
            access, conflicts, conflictedEntries, setActive: vi.fn(), queue, queueDashboards: vi.fn(), discard, flushNow,
            waitUntilReady: vi.fn().mockResolvedValue(true),
            profiles: () => profiles, templates: () => templates,
            readers: () => ({ profiles, older: { read: () => Promise.resolve(GONE), listKeys: () => Promise.resolve(GONE) } })
          }
        }
      ]
    });
    config = TestBed.inject(ConfigService);
    profiles.entries.set('p-1', entry('Mine'));
    profiles.entries.set('p-2', entry('Race'));
    profiles.openId = 'p-1';
    config.load(configOf(entry('Mine')), { id: 'p-1', name: 'Mine' });
    await config.refreshProfiles();
  });

  describe('a conflict of the open profile (CF-P1)', () => {
    const shown = () => config.dashboards().map(({ id }) => id);
    const LOST = 'The profile "Mine" was changed on another device. Your recent changes to it were not saved.';

    /** The open profile meets a conflict; its next read waits until the test answers it. */
    const conflictReadSlowly = async (): Promise<() => Promise<void>> => {
      profiles.entries.set('p-1', { ...entry('Elsewhere'), name: 'Mine' });
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      profiles.read.mockImplementationOnce(async id => { await held; return { ok: true, statusCode: 200, data: profiles.entries.get(id)! }; });
      conflictedEntries.set([{ collection: 'profiles', id: 'p-1' }]);
      conflicts.set(1);
      TestBed.tick();
      await vi.waitFor(() => expect(profiles.read).toHaveBeenCalledWith('p-1'));
      return async () => {
        release();
        await vi.waitFor(() => expect(toastShow).toHaveBeenCalled());
      };
    };

    it('stays on the profile opened before the answer, and says the changes of the other are not saved', async () => {
      const answer = await conflictReadSlowly();
      await config.openProfile('p-2');

      await answer();

      expect(config.profile()?.id).toBe('p-2');
      expect(shown()).toEqual(['d-Race']);
      expect(config.status()).toBe('ready');
      expect(toastShow).toHaveBeenCalledExactlyOnceWith(LOST, 0, false, 'issue');
    });

    it('stays on the template edited before the answer', async () => {
      templates.entries.set('t-1', entry('Club'));
      const answer = await conflictReadSlowly();
      await config.editTemplate('t-1');

      await answer();

      expect(config.editing()?.id).toBe('t-1');
      expect(shown()).toEqual(['d-Club']);
      expect(toastShow).toHaveBeenCalledExactlyOnceWith(LOST, 0, false, 'issue');
    });

    it('keeps the profile as it was opened again before the answer', async () => {
      const answer = await conflictReadSlowly();
      await config.openProfile('p-2');
      await config.openProfile('p-1');
      const document = config.document();

      await answer();

      expect(config.document()).toBe(document);
    });

    it('CF-G4 reads the profile shown, not the one another device opened', async () => {
      profiles.openId = 'p-2';
      const answer = await conflictReadSlowly();

      await answer();

      expect(config.profile()?.id).toBe('p-1');
      expect(shown()).toEqual(['d-Elsewhere']);
      expect(toastShow).toHaveBeenCalledExactlyOnceWith('The profile "Mine" was changed on another device. KIP loaded the latest version. Your recent changes were not saved.', 0, false, 'issue');
    });

    it('CF-G4 opens the profile the session has now when the one shown was deleted', async () => {
      profiles.entries.delete('p-1');
      profiles.openId = 'p-2';
      conflictedEntries.set([{ collection: 'profiles', id: 'p-1' }]);
      conflicts.set(1);
      TestBed.tick();

      await vi.waitFor(() => expect(config.profile()?.id).toBe('p-2'));
      expect(shown()).toEqual(['d-Race']);
    });
  });

  describe('profiles', () => {
    it('CF-B1 lists the profiles, one without a name as "My profile"', async () => {
      profiles.entries.set('p-3', { ...entry(''), name: null as unknown as string });

      await config.refreshProfiles();

      expect(names(config.profiles())).toEqual(['Mine', 'Race', 'My profile']);
    });

    it('CF-B4 opens a profile once what waited for the open one is saved, and shows its dashboards', async () => {
      const replaced = config.replaced();

      expect(await config.openProfile('p-2')).toBe('ok');

      expect(flushNow.mock.invocationCallOrder[0]).toBeLessThan(profiles.open.mock.invocationCallOrder[0]);
      expect(profiles.openId).toBe('p-2');
      expect(config.profile()).toEqual({ id: 'p-2', name: 'Race' });
      expect(config.dashboards().map(({ id }) => id)).toEqual(['d-Race']);
      expect(config.replaced()).toBe(replaced + 1);
      // What still waits for the profile open before goes to it.
      expect(discard).toHaveBeenLastCalledWith({ collection: 'profiles', id: 'p-2' });
    });

    it('CF-G4 reads the list again when the profile was deleted elsewhere', async () => {
      profiles.entries.delete('p-2');

      expect(await config.openProfile('p-2')).toBe('not-found');

      expect(names(config.profiles())).toEqual(['Mine']);
      expect(config.profile()?.id).toBe('p-1');
    });

    it.each([['of a newer KIP', entry('Race', 99)], ['that is no configuration', null]])('R4 does not open a profile %s', async (_, kept) => {
      profiles.entries.set('p-2', kept as INamedConfig);

      expect(await config.openProfile('p-2')).toBe('unusable');
      expect(profiles.openId).toBe('p-1');
    });

    it('R4 makes nothing from a template KIP cannot use, and says when it is gone', async () => {
      templates.entries.set('t-9', entry('Newer', 99));

      expect(await config.newProfile('Cruise', { kind: 'template', id: 't-9' })).toBe('unusable');
      expect(await config.newProfile('Cruise', { kind: 'template', id: 't-gone' })).toBe('not-found');
      expect(profiles.save).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty configuration', { kind: 'empty' } as const, []],
      ['the demo', { kind: 'demo' } as const, expect.arrayContaining([expect.anything(), expect.anything()])]
    ])('CF-B3 makes a new profile from %s, and opens it', async (_, source, dashboards) => {
      expect(await config.newProfile(' Cruise ', source)).toBe('ok');

      expect(config.profile()?.name).toBe('Cruise');
      expect(profiles.openId).toBe(config.profile()?.id);
      expect(profiles.entries.get(config.profile()!.id)).toMatchObject({ name: 'Cruise', dashboards });
      expect(names(config.profiles())).toContain('Cruise');
    });

    it('CF-B3 makes a new profile from a template, with ids of its own', async () => {
      templates.entries.set('t-1', entry('Club'));

      expect(await config.newProfile('Cruise', { kind: 'template', id: 't-1' })).toBe('ok');

      const made = profiles.entries.get(config.profile()!.id)!;
      expect(made.app).toEqual(entry('Club').app);
      expect(made.dashboards[0].id).not.toBe('d-Club');
      expect(made.dashboards[0].configuration?.[0].id).not.toBe('w-Club');
    });

    it('CF-S2 requires a name, and one not in use', async () => {
      expect(await config.newProfile('  ', { kind: 'empty' })).toBe('name-required');
      expect(await config.newProfile('race ', { kind: 'empty' })).toBe('name-taken');
      expect(await config.renameProfile('p-1', 'RACE')).toBe('name-taken');
      expect(profiles.save).not.toHaveBeenCalled();
    });

    it('CF-B2 renames a profile; the open one keeps its new name', async () => {
      expect(await config.renameProfile('p-1', 'Helm ')).toBe('ok');

      expect(config.profile()).toEqual({ id: 'p-1', name: 'Helm' });
      expect(names(config.profiles())).toEqual(['Helm', 'Race']);
    });

    it('CF-B2 duplicates a profile as "<name> copy", the open one as it shows, without opening it', async () => {
      config.setSettings({ splitShellSide: 'right' });

      expect(await config.duplicateProfile('p-1')).toBe('ok');

      expect(names(config.profiles())).toEqual(['Mine', 'Race', 'Mine copy']);
      const copy = [...profiles.entries.values()].find(({ name }) => name === 'Mine copy')!;
      expect(copy.app?.splitShellSide).toBe('right');
      expect(copy.dashboards[0].id).not.toBe('d-Mine');
      expect(config.profile()?.id).toBe('p-1');
    });

    it('CF-B2 deletes a profile, never the open one', async () => {
      expect(await config.deleteProfile('p-1')).toBe('refused');
      expect(await config.deleteProfile('p-2')).toBe('ok');

      expect(names(config.profiles())).toEqual(['Mine']);
    });

    it('says when it cannot save, and changes nothing', async () => {
      profiles.failing = DOWN;

      expect(await config.newProfile('Cruise', { kind: 'empty' })).toBe('failed');
      expect(config.profile()?.id).toBe('p-1');
    });

    it('CF-C refuses everything to read-only access', async () => {
      access.set(configAccessFor(sessionOf('user', { name: 'guest', level: 'readonly' })));

      expect(await config.newProfile('Cruise', { kind: 'empty' })).toBe('refused');
      expect(await config.openProfile('p-2')).toBe('refused');
      expect(await config.uploadProfile(configOf(entry('a')), 'a')).toBe('refused');
      expect(await config.renameProfile('p-2', 'b')).toBe('refused');
    });

    describe('CF-B5 upload', () => {
      it('makes a profile of a file and opens it, with dashboards and widgets of its own', async () => {
        expect(await config.uploadProfile(entry('Cruise'), 'Cruise')).toBe('ok');

        expect(config.profile()?.name).toBe('Cruise');
        const [dashboard] = config.dashboards();
        expect(dashboard.id).not.toBe('d-Cruise');
        expect(dashboard.configuration?.[0].id).not.toBe('w-Cruise');
      });

      it('CF-U2 upgrades a configuration of an earlier KIP before it is saved', async () => {
        expect(await config.uploadProfile(doc('Old', 12), 'Old')).toBe('ok');

        expect(profiles.entries.get(config.profile()!.id)?.app?.configVersion).toBe(13);
      });

      it.each([[{ app: { configVersion: 99 }, theme: null, dashboards: [] }], [{ hello: 'world' }]])('makes nothing of a file KIP cannot use', async value => {
        expect(await config.uploadProfile(value, 'Bad')).toBe('unusable');
        expect(profiles.save).not.toHaveBeenCalled();
      });

      it('asks what to do with a name in use, then replaces that profile or keeps both', async () => {
        expect(await config.uploadProfile(entry('New race'), 'race')).toBe('name-taken');

        expect(await config.uploadProfile(entry('New race'), 'race', 'replace')).toBe('ok');
        expect(config.profile()).toEqual({ id: 'p-2', name: 'Race' });
        // Replace keeps the file's ids.
        expect(config.dashboards().map(({ id }) => id)).toEqual(['d-New race']);

        expect(await config.uploadProfile(entry('New race'), 'race', 'keep-both')).toBe('ok');
        expect(config.profile()?.name).toBe('race 2');
        expect(names(config.profiles())).toEqual(['Mine', 'Race', 'race 2']);
      });
    });
  });

  describe('templates', () => {
    beforeEach(async () => {
      templates.entries.set('t-1', entry('Club'));
      await config.refreshTemplates();
    });

    it('CF-A3 makes, renames, duplicates and deletes templates', async () => {
      expect(await config.newTemplate('Fleet', { kind: 'empty' })).toBe('ok');
      await config.doneEditing();
      const fleet = config.templates()!.find(({ name }) => name === 'Fleet')!.id;
      expect(await config.renameTemplate(fleet, 'Club')).toBe('name-taken');
      expect(await config.renameTemplate(fleet, 'Regatta')).toBe('ok');
      expect(await config.duplicateTemplate('t-1')).toBe('ok');
      expect(await config.deleteTemplate(fleet)).toBe('ok');

      expect(names(config.templates())).toEqual(['Club', 'Club copy']);
      expect(config.profile()?.id).toBe('p-1');
    });

    it('CF-A4 adds a template from a file, without opening anything', async () => {
      expect(await config.uploadTemplate(entry('Fleet'), 'Club')).toBe('name-taken');
      expect(await config.uploadTemplate(entry('Fleet'), 'Club', 'keep-both')).toBe('ok');

      expect(names(config.templates())).toEqual(['Club', 'Club 2']);
      expect(config.profile()?.id).toBe('p-1');
    });

    it('CF-A5 makes a template of a copy of a profile, under its name made free', async () => {
      templates.entries.set('t-2', entry('Race'));

      expect(await config.saveAsTemplate('p-2')).toBe('ok');

      expect(names(config.templates())).toEqual(['Club', 'Race', 'Race 2']);
    });

    it('CF-A5 names the template after the profile as it is now, renamed elsewhere since the list was read', async () => {
      profiles.entries.set('p-2', entry('Regatta'));

      await config.saveAsTemplate('p-2');

      expect(names(config.templates())).toEqual(['Club', 'Regatta']);
    });

    it('CF-A6 sets the default template from a template, tells once it changed since, and removes it', async () => {
      expect(await config.setDefaultTemplate('t-1')).toBe('ok');
      expect(templates.defaultConfig).toEqual(configOf(entry('Club')));
      expect(config.defaultTemplate()).toEqual({ sourceId: 't-1', changedSince: false });

      templates.entries.set('t-1', { ...entry('Club'), theme: { themeName: 'night' } });
      await config.refreshTemplates();
      expect(config.defaultTemplate()).toEqual({ sourceId: 't-1', changedSince: true });

      expect(await config.removeDefaultTemplate()).toBe('ok');
      expect(config.defaultTemplate()).toBeNull();
    });

    it('CF-A6 removes the default template with the template it was set from', async () => {
      await config.setDefaultTemplate('t-1');

      await config.deleteTemplate('t-1');

      expect(templates.defaultConfig).toBeNull();
      expect(config.defaultTemplate()).toBeNull();
    });

    it('refuses to write templates without admin rights', async () => {
      access.set(configAccessFor(sessionOf('user', { name: 'crew', level: 'readwrite' })));

      expect(await config.newTemplate('Fleet', { kind: 'empty' })).toBe('refused');
      expect(await config.setDefaultTemplate('t-1')).toBe('refused');
      expect(await config.saveAsTemplate('p-1')).toBe('refused');
      expect(templates.save).not.toHaveBeenCalled();
    });
  });

  describe('CF-A1 the template mode', () => {
    beforeEach(async () => {
      templates.entries.set('t-1', entry('Club'));
      await config.refreshTemplates();
    });

    it('shows a template in place of the profile, saves its changes into it, and gives the profile back with Done', async () => {
      const replaced = config.replaced();

      expect(await config.editTemplate('t-1')).toBe('ok');

      expect(flushNow).toHaveBeenCalled();
      expect(config.editing()).toEqual({ id: 't-1', name: 'Club' });
      expect(config.profile()).toEqual({ id: 'p-1', name: 'Mine' });
      expect(config.dashboards().map(({ id }) => id)).toEqual(['d-Club']);
      expect(config.replaced()).toBe(replaced + 1);

      config.setSettings({ autoNightMode: true });
      expect(queue.mock.lastCall?.[0][0].location).toEqual({ collection: 'templates', id: 't-1' });

      await config.doneEditing();
      expect(config.editing()).toBeNull();
      expect(config.dashboards().map(({ id }) => id)).toEqual(['d-Mine']);
      expect(config.replaced()).toBe(replaced + 2);
    });

    it('gives the profile back without opening its first dashboard when Done takes the admin elsewhere', async () => {
      await config.editTemplate('t-1');
      const replaced = config.replaced();

      await config.doneEditing({ opensFirst: false });

      expect(config.dashboards().map(({ id }) => id)).toEqual(['d-Mine']);
      expect(config.replaced()).toBe(replaced);
    });

    it('CF-A3 edits a new template once it is made', async () => {
      expect(await config.newTemplate('Fleet', { kind: 'empty' })).toBe('ok');

      expect(config.editing()?.name).toBe('Fleet');
    });

    it('CF-A2 keeps the template being edited from being deleted, and follows its new name', async () => {
      await config.editTemplate('t-1');

      expect(await config.deleteTemplate('t-1')).toBe('refused');
      expect(await config.renameTemplate('t-1', 'Regatta')).toBe('ok');
      expect(config.editing()).toEqual({ id: 't-1', name: 'Regatta' });
    });

    it('CF-A4 shows the new dashboards when an upload replaces the template being edited', async () => {
      await config.editTemplate('t-1');

      expect(await config.uploadTemplate(entry('Fleet'), 'Club', 'replace')).toBe('ok');

      expect(config.editing()).toEqual({ id: 't-1', name: 'Club' });
      expect(config.dashboards().map(({ id }) => id)).toEqual(['d-Fleet']);
    });

    it.each([['opening another profile', 'p-2'], ['opening the profile it left', 'p-1']])('ends with %s', async (_, id) => {
      await config.editTemplate('t-1');

      expect(await config.openProfile(id)).toBe('ok');

      expect(config.editing()).toBeNull();
      expect(config.profile()?.id).toBe(id);
    });

    it('reads the open profile as it is kept while a template is shown in its place', async () => {
      await config.editTemplate('t-1');

      expect(await config.readProfile('p-1')).toMatchObject({ ok: true, data: { name: 'Mine', dashboards: [{ id: 'd-Mine' }] } });
      expect(await config.duplicateProfile('p-1')).toBe('ok');
      expect([...profiles.entries.values()].find(({ name }) => name === 'Mine copy')?.app).toEqual(entry('Mine').app);
    });

    it('stays on the template when the profile cannot be read at Done', async () => {
      await config.editTemplate('t-1');
      profiles.failing = DOWN;

      expect(await config.doneEditing()).toMatchObject({ kind: 'error' });

      expect(config.editing()?.id).toBe('t-1');
      expect(config.status()).toBe('ready');
    });

    it('does not edit a template of an older version: its upgrade would land in the profile', async () => {
      templates.entries.set('t-2', entry('Old', 12));

      expect(await config.editTemplate('t-2')).toBe('unusable');
      expect(config.editing()).toBeNull();
    });

    it('puts a whole configuration, such as the demo, into the template being edited, and stays in the mode', async () => {
      await config.editTemplate('t-1');

      expect(await config.loadDemo()).toBe(true);

      expect(config.editing()?.id).toBe('t-1');
      expect(templates.entries.get('t-1')?.dashboards.length).toBeGreaterThan(1);
      expect(profiles.entries.get('p-1')).toEqual(entry('Mine'));
    });

    it('sets the default template from the template being edited as it shows', async () => {
      await config.editTemplate('t-1');
      config.setSettings({ autoNightMode: true });

      await config.setDefaultTemplate('t-1');

      expect(templates.defaultConfig?.app?.autoNightMode).toBe(true);
    });

    it('refuses the template mode without admin rights', async () => {
      access.set(configAccessFor(sessionOf('user', { name: 'crew', level: 'readwrite' })));

      expect(await config.editTemplate('t-1')).toBe('refused');
    });

    it('CF-G2 gives the profile back when the admin rights are lost', async () => {
      await config.editTemplate('t-1');

      access.set(configAccessFor(sessionOf('user', { name: 'skipper', level: 'readwrite' })));
      TestBed.tick();

      access.set(configAccessFor(sessionOf('user', { name: 'skipper', level: 'readwrite' })));
      TestBed.tick();

      await vi.waitFor(() => expect(config.editing()).toBeNull());
      expect(toastShow).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('no longer have permission to edit templates'), 0, false, 'issue');
      expect(flushNow).not.toHaveBeenCalledAfter(toastShow);
    });

    it('CF-P1 reads the template being edited again when it changed elsewhere, and gives the profile back when it is gone', async () => {
      await config.editTemplate('t-1');
      templates.entries.set('t-1', entry('Elsewhere'));

      conflictedEntries.set([{ collection: 'templates', id: 't-1' }]);
      conflicts.set(1);
      TestBed.tick();
      await vi.waitFor(() => expect(config.dashboards().map(({ id }) => id)).toEqual(['d-Elsewhere']));
      expect(config.editing()?.id).toBe('t-1');

      templates.entries.delete('t-1');
      conflicts.set(2);
      TestBed.tick();
      await vi.waitFor(() => expect(config.editing()).toBeNull());
    });

    it('CF-P1 does not move away from the template for a conflict of the profile it left', async () => {
      await config.editTemplate('t-1');

      conflictedEntries.set([{ collection: 'profiles', id: 'p-1' }]);
      conflicts.set(1);
      TestBed.tick();
      await Promise.resolve();

      expect(config.editing()?.id).toBe('t-1');
    });
  });
});

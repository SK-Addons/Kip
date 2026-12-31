import { describe, expect, it } from 'vitest';
import type { IConfig } from '../interfaces/app-settings.interfaces';
import {
  copiedConfig, demoConfig, duplicateName, examineUpload, profileActions, readsDefaultTemplate, templateActions, freshProfiles, nameProblem, profileName, sameName, startingConfig, uniqueName, uniqueNames,
  upgradedProfiles, upgradedTemplates
} from './config-rules';

const config = (id: string): IConfig => ({
  app: { configVersion: 13 },
  theme: null,
  dashboards: [{ id, configuration: [{ id: `w-${id}`, props: { widgetProperties: { uuid: `w-${id}` } } }] }]
}) as unknown as IConfig;

describe('config rules', () => {
  it('D7 starts from the default template, else KIP\'s blank configuration, as a copy of its own', () => {
    const template = config('club');

    const start = startingConfig(template);
    expect(start).toEqual(template);
    expect(start).not.toBe(template);
    expect(startingConfig(null)).toMatchObject({ app: { configVersion: 13 }, dashboards: [] });
  });

  it('D7 reads the default template on the server, and in a browser without an account (C4), not with security off (C1)', () => {
    expect(readsDefaultTemplate('server', false)).toBe(true);
    expect(readsDefaultTemplate('server-read-only', false)).toBe(true);
    expect(readsDefaultTemplate('browser', true)).toBe(true);
    expect(readsDefaultTemplate('browser', false)).toBe(false);
  });

  it('CF-B3 offers the demo as a starting point', () => {
    expect(demoConfig().dashboards.length).toBeGreaterThan(1);
  });

  it('CF-B2/CF-B3 gives a copy new dashboard and widget ids, so it shares no history with its source', () => {
    const source = config('a');

    const copy = copiedConfig(source);

    const [dashboard] = copy.dashboards;
    const [widget] = dashboard.configuration ?? [];
    expect(dashboard.id).not.toBe('a');
    expect(widget.id).not.toBe('w-a');
    expect(widget.props?.['widgetProperties']).toEqual({ uuid: widget.id });
    expect(source).toEqual(config('a'));
  });

  it('CF-G7 starts fresh with one profile, "My profile", which opens', () => {
    const { id, entries } = freshProfiles(config('a'));

    expect(id).toMatch(/^p-/);
    expect(entries).toEqual([[id, { name: 'My profile', ...config('a') }]]);
  });

  it('§3 names a profile that has none "My profile"', () => {
    expect(profileName(' Race ')).toBe('Race');
    expect(profileName('  ')).toBe('My profile');
    expect(profileName(null)).toBe('My profile');
  });

  it('§3 takes names that differ only in case or end spaces for the same name', () => {
    expect(sameName('Race ', 'race')).toBe(true);
    expect(sameName('Race', 'Race 2')).toBe(false);
  });

  it('CF-S2 requires a name, and one not in use', () => {
    expect(nameProblem('  ', [])).toBe('required');
    expect(nameProblem(' race', ['Race'])).toBe('taken');
    expect(nameProblem('Cruise', ['Race'])).toBeNull();
  });

  it('CF-B5 finds a free name for Keep both, and CF-B2 for a duplicate', () => {
    expect(uniqueName('Fleet', ['Race'])).toBe('Fleet');
    expect(uniqueName('Race', ['race', 'Race 2'])).toBe('Race 3');
    expect(uniqueNames(['Race', 'race'])).toEqual(['Race', 'race 2']);
    expect(duplicateName('Race', ['Race'])).toBe('Race copy');
    expect(duplicateName('Race', ['Race', 'Race copy'])).toBe('Race copy 2');
  });

  it('CF-B5/CF-U2 says what a file uploaded is: this KIP\'s, an earlier one\'s, or one KIP cannot use', () => {
    expect(examineUpload({ name: ' Race ', ...config('a') })).toEqual({ kind: 'current', config: config('a'), name: 'Race' });
    expect(examineUpload({ ...config('a'), app: { configVersion: 12 } })).toMatchObject({ kind: 'older', name: null });
    expect(examineUpload({ ...config('a'), app: { configVersion: 99 } })).toEqual({ kind: 'unusable', why: expect.stringContaining('newer'), reason: 'newer' });
    expect(examineUpload({ hello: 'world' })).toEqual({ kind: 'unusable', why: expect.stringContaining('not a valid configuration'), reason: 'not-kip' });
    expect(examineUpload({ ...config('a'), app: { configVersion: 10 } })).toMatchObject({ kind: 'unusable', reason: 'too-old' });
  });

  it('CF-B2 gives the open profile no Open and no Delete, and an admin Save as template; Download is last', () => {
    expect(profileActions({ open: false, shown: false, admin: false })).toEqual(['open', 'rename', 'duplicate', 'delete', 'download']);
    expect(profileActions({ open: true, shown: true, admin: true })).toEqual(['rename', 'duplicate', 'save-as-template', 'download']);
    // In the template mode, the profile left is not shown, and still the open one.
    expect(profileActions({ open: true, shown: false, admin: false })).toEqual(['open', 'rename', 'duplicate', 'download']);
  });

  it('CF-A2/CF-A6 gives the template being edited no Edit and no Delete, and the default template\'s source Update and Remove', () => {
    expect(templateActions({ editing: false, isDefault: false, changedSince: false })).toEqual(['edit', 'rename', 'duplicate', 'delete', 'set-default', 'download']);
    expect(templateActions({ editing: true, isDefault: true, changedSince: false })).toEqual(['rename', 'duplicate', 'remove-default', 'download']);
    expect(templateActions({ editing: false, isDefault: true, changedSince: true })).toEqual(['edit', 'rename', 'duplicate', 'delete', 'update-default', 'remove-default', 'download']);
  });

  describe('CF-U1 the upgrade from KIP 3 and 4', () => {
    it('makes the configuration in use the open profile, "My profile", and the other named ones profiles under their names', () => {
      const made = upgradedProfiles([
        { name: 'race', config: config('r') },
        { name: 'default', config: config('d') },
        { name: 'My profile', config: config('m') }
      ], 'default');

      expect(made?.entries.map(([, entry]) => entry.name)).toEqual(['My profile', 'race', 'My profile 2']);
      expect(made?.entries[0]).toEqual([made?.id, { name: 'My profile', ...config('d') }]);
      expect(new Set(made?.entries.map(([id]) => id)).size).toBe(3);
      // The backups share no history with the one in use.
      expect(made?.entries[1][1].dashboards[0].id).not.toBe('r');
    });

    it('opens the first one when none was in use, and makes none from nothing', () => {
      expect(upgradedProfiles([{ name: 'race', config: config('r') }], 'default')?.entries).toEqual([[expect.stringMatching(/^p-/), { name: 'race', ...config('r') }]]);
      expect(upgradedProfiles([], 'default')).toBeNull();
    });

    it('makes Global\'s configurations templates under their names, free of the templates already there', () => {
      const templates = upgradedTemplates([{ name: 'Club', config: config('c') }, { name: 'fleet', config: config('f') }], ['club']);

      expect(templates).toEqual([
        [expect.stringMatching(/^t-/), { name: 'Club 2', ...config('c') }],
        [expect.stringMatching(/^t-/), { name: 'fleet', ...config('f') }]
      ]);
    });
  });
});

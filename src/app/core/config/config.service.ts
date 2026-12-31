import { computed, effect, inject, untracked } from '@angular/core';
import { patchState, signalStore, withComputed, withFeature, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import type { NgGridStackWidget } from 'gridstack/dist/angular';
import { isEqual, omit } from 'lodash-es';
import { AuthenticationService } from '../session/authentication.service';
import type { IAppConfig, IConfig } from '../interfaces/app-settings.interfaces';
import type { IJsonPatchOperation } from './application-data-api-client.service';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { ToastService } from '../ui/toast.service';
import type { Dashboard } from '../dashboard/dashboard.service';
import { LATEST_CONFIG_VERSION, NOT_A_CONFIGURATION_MESSAGE, READ_ONLY_SAVE_MESSAGE, whyRefused } from './config-file';
import type { TConfigStorage } from './config-access';
import { checked, keptBrowserConfig, loadFromBrowser, loadFromServer, loadProfile, loadReadOnly, readDefaultTemplate, TConfigLoad } from './config-loader';
import { IEntryLocation, IEntryRef, named, newEntryId, PROFILES_KEY, shownAt, templateAt, TEMPLATES_KEY } from './config-entries';
import { editableTemplate } from './config-collection';
import { copiedConfig, DEFAULT_PROFILE_NAME, demoConfig, freshProfiles, profileName, readsDefaultTemplate, startingConfig } from './config-rules';
import { DEFAULT_SETTINGS, IKipSettings, normalizeSettings, settingsOf, TSettingKey } from './config-settings';
import { ConfigWriterService } from './config-writer.service';
import { withProfiles } from './config-profiles.feature';
import { withTemplates } from './config-templates.feature';
import { withUpgrade } from './config-upgrade.feature';
import {
  addDashboard, blankDashboard, IDashboardsChange, moveDashboard, removeDashboard, saveLayout, TDashboardOptions, updateDashboard,
  withStartingDashboard
} from './config-dashboards';

/** Told when the profile shown was read again, after another device changed it. */
const conflictMessage = (name: string): string =>
  `“${name}” was changed on another device. You now see that version. Your last changes were not saved.`;
/** Told when the changes of a profile not open were refused: it changed on another device. */
const otherProfileConflict = (name: string | undefined): string =>
  `${name ? `“${name}”` : 'A profile'} was changed on another device. Your last changes to it were not saved.`;
const TEMPLATE_CONFLICT_MESSAGE = 'This template was changed on another device. You now see that version. Your last changes were not saved.';
const TEMPLATE_GONE_MESSAGE = 'This template could not be loaded. You are back on your profile.';
const PROFILE_NOT_READ_MESSAGE = 'Your profile could not be loaded. Your changes are not being saved. Select Done to try again.';
const TEMPLATE_RIGHTS_LOST_MESSAGE = 'You can no longer edit templates. You are back on your profile.';
const CONFLICT_NOT_READ_MESSAGE = 'Your profile was changed on another device and could not be loaded. Your last change was not saved.';
/** Told when the profile, changed on another device, is one KIP cannot use: only the next start asks what to do. */
const PROFILE_UNUSABLE_MESSAGE = 'Your profile was changed on another device and can no longer be used. Your changes are not being saved. Restart the app or this device.';
const INCOMPATIBLE_MESSAGE = 'This configuration does not work with this version of the app.';

/** `loading`: no configuration yet. `upgrade-required`: an older one, nothing is saved until it is upgraded. */
export type TConfigStatus = 'loading' | 'upgrade-required' | 'ready';

interface IConfigState {
  settings: IKipSettings;
  /** The saved dashboards, never changed in place. */
  dashboards: Dashboard[];
  /**
   * Whether the file has these dashboards. `empty` (an empty list) or `absent` (no list): the dashboards shown are
   * a blank one, and the first change writes the whole list.
   */
  dashboardsInFile: 'saved' | 'empty' | 'absent';
  /** Not saved: lasts until KIP reloads. Turns off the path check in the widget options. */
  disablePathValidation: boolean;
  status: TConfigStatus;
  /** The identity the configuration was loaded for: its operations are saved for that identity only. Null before the session is known. */
  loadedFor: string | null;
  /** The whole configuration as loaded: its version, and what an upgrade reads. */
  document: IConfig | null;
  /**
   * The profile the configuration is, where its changes are saved. Null when it is none: an older one waiting for its
   * upgrade, or a read-only session's starting configuration, whose changes last until KIP reloads.
   */
  profile: IEntryRef | null;
  /**
   * The template the admin edits (CF-A1): KIP shows it in place of the profile, and saves its changes into it. The
   * profile stays as it was, and comes back with `doneEditing()`. Null out of the template mode.
   */
  editing: IEntryRef | null;
  /**
   * Counts the configurations that replaced the whole one: the app shows the first dashboard of each, unless the
   * operation takes the user elsewhere (Done in the template mode). A counter, not `document`: a configuration read
   * again after a conflict changes `document` too, and must not move the user.
   */
  replaced: number;
}

/**
 * KIP's configuration in the app: its settings as signals (`config.settings.nightModeBrightness()`), and the
 * operations that change them. A change applies at once; `ConfigWriterService` saves it where the session's
 * access says (`access()`), with the identity the configuration was loaded for.
 *
 * @example
 *   const config = inject(ConfigService);
 *   config.setSettings({ autoNightMode: true });
 */
export const ConfigService = signalStore(
  withState<IConfigState>({
    // KIP always shows a dashboard, a configuration loaded or not.
    settings: DEFAULT_SETTINGS, dashboards: [blankDashboard()], dashboardsInFile: 'absent', disablePathValidation: false, status: 'loading', loadedFor: null, document: null, profile: null, editing: null, replaced: 0
  }),
  withProps(() => {
    const writer = inject(ConfigWriterService);
    return {
      _writer: writer,
      _auth: inject(AuthenticationService),
      _toast: inject(ToastService),
      /** What the session may do with the configuration. */
      access: writer.access
    };
  }),
  withComputed(store => ({
    /** The configuration as it is now, for a backup or a copy: settings, theme and dashboards. */
    currentDocument: computed<IConfig>(() => ({
      app: { ...omit(store.settings(), 'themeName'), configVersion: store.document()?.app?.configVersion ?? LATEST_CONFIG_VERSION } as IAppConfig,
      theme: { themeName: store.settings.themeName() },
      dashboards: store.dashboards()
    }))
  })),
  withMethods(store => {
    const fromServer = (load: typeof loadFromServer) => async (): Promise<TConfigLoad> =>
      await store._writer.waitUntilReady() ? load(store._writer.readers()) : { kind: 'error', status: undefined };
    const loaders: Record<TConfigStorage, () => Promise<TConfigLoad>> = {
      server: fromServer(loadFromServer),
      'server-read-only': fromServer(loadReadOnly),
      browser: () => loadFromBrowser(store._writer.browserReaders())
    };
    /** The starting configuration (D7): the default template when the session may read it, else the blank one. */
    const starting = async (fromTemplate: boolean): Promise<IConfig> =>
      startingConfig(fromTemplate ? await readDefaultTemplate(store._writer.templates()) : null);
    /** The starting configuration of this session, with its dashboard. */
    const startingDocument = async (): Promise<IConfig> =>
      withStartingDashboard(await starting(readsDefaultTemplate(store.access().storage, store._auth.session().kind === 'anonymous')));
    /** Where the changes of what KIP shows are saved: the template being edited, else the open profile. */
    const location = (): IEntryLocation | null => shownAt(store.editing(), store.profile());
    const identity = (): string => store.loadedFor() ?? store._auth.identity();

    /**
     * Applies a change of the dashboards, and saves it. A list the file does not have yet is written whole, after a
     * test that the file's list is still empty (an absent list cannot be tested).
     */
    const changeDashboards = (change: IDashboardsChange | null): void => {
      if (!change) return;
      const inFile = store.dashboardsInFile();
      const whole: IJsonPatchOperation = { op: 'add', path: '/dashboards', value: change.dashboards };
      const patch = inFile === 'saved' ? change.patch : inFile === 'empty' ? [{ op: 'test' as const, path: '/dashboards', value: [] }, whole] : [whole];
      patchState(store, { dashboards: change.dashboards, dashboardsInFile: 'saved' });
      const at = location();
      if (at) store._writer.queueDashboards({ patch, dashboards: change.dashboards, identity: identity(), location: at });
    };

    /**
     * Takes a whole configuration. Missing or invalid settings have their default, a configuration without
     * settings included; nothing is written. An older configuration waits for its upgrade, and
     * nothing is saved meanwhile. One read before the first session check answered (this browser's) belongs
     * to no identity yet.
     *
     * @param loaded The configuration.
     * @param profile The profile it is; none for a configuration whose changes are not saved.
     * @param editing The template it is, in the template mode: the profile stays the open one.
     * @example config.load(document);
     */
    const load = (loaded: IConfig, profile: IEntryRef | null = null, editing: IEntryRef | null = null): void => {
      const document = loaded.app ? loaded : { ...loaded, app: { configVersion: LATEST_CONFIG_VERSION } as IAppConfig };
      const status: TConfigStatus = document.app?.configVersion === LATEST_CONFIG_VERSION ? 'ready' : 'upgrade-required';
      const loadedFor = store._auth.session().kind === 'unknown' ? null : store._auth.identity();
      const list = Array.isArray(document.dashboards) ? document.dashboards : null;
      const dashboardsInFile = list === null ? 'absent' : list.length > 0 ? 'saved' : 'empty';
      // Nothing is written at load: a file without dashboards shows a blank one until the first change. The same
      // dashboards read again keep their reference: nothing that shows them starts over.
      const read = withStartingDashboard(document).dashboards;
      const dashboards = isEqual(read, store.dashboards()) ? store.dashboards() : read;
      // Changes made on the configuration this one replaces are dropped with it. Those of another profile, open
      // before, still go to it (CF-B4).
      store._writer.discard(shownAt(editing, profile) ?? undefined);
      patchState(store, { settings: settingsOf(document.app, document.theme), dashboards, dashboardsInFile, status, loadedFor, document, profile, editing });
      store._writer.setActive(status === 'ready');
    };

    /**
     * Replaces the open profile's whole configuration where the session's access says, then shows it: everything
     * follows through its signals, without reloading KIP, and the app opens its first dashboard. Without an open
     * profile (an older configuration upgraded), it becomes a new one, "My profile". The changes not saved yet are
     * dropped first. Refused, and told, for read-only access and for what is not a whole configuration; a failed
     * save is told too, and the configuration shown stays.
     *
     * @param document The new configuration.
     * @param quiet A failed save is not told: the caller tries again.
     * @returns True once it is saved and shown.
     * @example await config.replaceDocument(restored);
     */
    const replaceDocument = async (document: IConfig, quiet = false): Promise<boolean> => {
      if (!store.access().canReplace) {
        store._toast.error(READ_ONLY_SAVE_MESSAGE);
        return false;
      }
      // Saved, what KIP cannot use would stop it at its next start (R4).
      const refused = whyRefused(document);
      if (refused) {
        console.error('[Config Service] Configuration refused', refused);
        store._toast.error(refused === NOT_A_CONFIGURATION_MESSAGE ? refused : INCOMPATIBLE_MESSAGE);
        return false;
      }
      // In the template mode, the whole configuration goes into the template being edited, which stays shown.
      const editing = store.editing();
      if (editing) {
        const result = await store._writer.templates().save(editing.id, named(profileName(editing.name), document));
        if (!result.ok) return saved(result, document, editing, quiet);
        edit(document, editing);
        return true;
      }
      const open = store.profile();
      const profile = { id: open?.id ?? newEntryId(PROFILES_KEY), name: profileName(open?.name) };
      return saved(await store._writer.profiles().saveOpen(profile.id, named(profile.name, document)), document, profile, quiet);
    };

    /** Shows a configuration saved in place of the one shown: the app opens its first dashboard. */
    const show = (document: IConfig, profile: IEntryRef): void => {
      load(document, profile);
      patchState(store, { replaced: store.replaced() + 1 });
    };

    /** Shows a template to edit in place of the profile (CF-A1): the app opens its first dashboard. */
    const edit = (document: IConfig, template: IEntryRef): void => {
      load(document, store.profile(), template);
      patchState(store, { replaced: store.replaced() + 1 });
    };

    /** Shows a configuration that replaced the whole one, once it is saved; a failed save is told, unless `quiet`. */
    const saved = (result: ISkHttpResult<unknown>, document: IConfig, profile: IEntryRef, quiet: boolean): boolean => {
      if (!result.ok) {
        // The session is over: its user is gone, and the next one asked for nothing.
        if (!quiet && result.error.reason !== 'cancelled') {
          console.error('[Config Service] Configuration not saved', result.error.message);
          store._toast.error('Configuration not saved. Try again.');
        }
        return false;
      }
      show(document, profile);
      return true;
    };

    /**
     * This browser's first start (C1, C4, C8): it starts from the template when the session may read it (anonymous
     * read), else from the blank configuration, as "My profile". A configuration it kept before profiles becomes
     * that profile. One of an older version waits for its upgrade, which saves it.
     */
    const startBrowser = async (found: TConfigLoad): Promise<TConfigLoad> => {
      if (found.kind === 'loaded' && !found.earlier) return found;
      if (found.kind === 'loaded' && found.document.app?.configVersion !== LATEST_CONFIG_VERSION) return found;
      if (found.kind !== 'loaded' && found.kind !== 'missing') return found;
      // Without the template's dashboards, none is saved: the blank one shows until the user changes it, and a
      // browser never used keeps no dashboards to offer at a first sign-in.
      const document = found.kind === 'loaded' ? found.document : await starting(readsDefaultTemplate('browser', store._auth.session().kind === 'anonymous'));
      const profile = { id: newEntryId(PROFILES_KEY), name: DEFAULT_PROFILE_NAME };
      // Not saved (storage full, or off in private mode): KIP still starts with it; its changes fail and are told.
      await store._writer.profiles().saveOpen(profile.id, named(profile.name, document));
      return { kind: 'loaded', document, profile };
    };

    /** What the session's configuration is, read where its access says; nothing is shown yet. */
    const readForSession = async (): Promise<TConfigLoad> => {
      const storage = store.access().storage;
      const found = checked(await loaders[storage]());
      if (storage === 'browser') return startBrowser(found);
      // Read-only, it cannot save: no first start, the starting configuration for the visit (C3, C7).
      if (storage === 'server-read-only' && found.kind === 'missing') return { kind: 'loaded', document: withStartingDashboard(await starting(true)) };
      return found;
    };

    /** A profile read again after a conflict; when it is gone, the one the session opens now (CF-G4). */
    const readAgain = async (id: string): Promise<TConfigLoad> => {
      if (store.access().storage !== 'browser' && !await store._writer.waitUntilReady()) return { kind: 'error', status: undefined };
      const found = checked(await loadProfile(store._writer.readers().profiles, id));
      return found.kind === 'error' && found.status === 404 ? readForSession() : found;
    };

    return {
      load,
      _show: show,
      _edit: edit,
      _renamedTemplate(id: string, name: string): void {
        const editing = store.editing();
        if (editing?.id === id) patchState(store, { editing: { id, name } });
      },
      _renamed(name: string): void {
        const profile = store.profile();
        if (profile) patchState(store, { profile: { ...profile, name } });
      },

      /**
       * Reads the configuration where the session's access says, and takes it: the user's or device's on the
       * server, a read-only one with its fallbacks, or this browser's. It can be called again for another session.
       *
       * @returns What was found; on anything but `loaded` the store keeps waiting.
       * @example const found = await config.loadForSession(); if (found.kind === 'missing') askFirstStartQuestions();
       */
      async loadForSession(): Promise<TConfigLoad> {
        patchState(store, { status: 'loading' });
        store._writer.setActive(false);
        const found = await readForSession();
        if (found.kind === 'loaded') load(found.document, found.profile ?? null);
        return found;
      },

      /**
       * Reads the profile shown again, which changed elsewhere (CF-P1), and takes it: that profile, not the one another
       * device opened since. Nothing is taken when KIP shows something else once the answer is there.
       *
       * @param id The profile.
       * @returns What was found; null when KIP shows something else by then.
       */
      async _reloadProfile(id: string): Promise<TConfigLoad | null> {
        // Each configuration taken is a new document: the same one means that nothing was opened meanwhile.
        const shown = store.document();
        const before = store.status();
        patchState(store, { status: 'loading' });
        store._writer.setActive(false);
        const found = await readAgain(id);
        if (store.document() !== shown) return null;
        if (found.kind === 'loaded') load(found.document, found.profile ?? null);
        else patchState(store, { status: before });
        // Not read: KIP saves again. One it cannot use: nothing more is written into it (R4).
        if (found.kind !== 'loaded' && found.kind !== 'unusable') store._writer.setActive(before === 'ready');
        return found;
      },

      /**
       * Saves the dashboards this browser keeps as the account's or device's first profile (C2, C6), with ids of their
       * own: this browser's profile stays, and shares no history with it.
       *
       * @param kept What `keptBrowserConfig()` gave.
       * @returns True once it is saved and shown.
       * @example await config.keepBrowserConfig(kept);
       */
      keepBrowserConfig(kept: IConfig): Promise<boolean> {
        return replaceDocument(copiedConfig(kept), true);
      },

      /**
       * The configuration this browser keeps, when it has dashboards, for a first start that offers to keep them
       * (C2, C6).
       *
       * @returns It, or null when there is none worth keeping.
       * @example if (await config.keptBrowserConfig()) offerToKeepIt();
       */
      keptBrowserConfig(): Promise<IConfig | null> {
        return keptBrowserConfig(store._writer.browserReaders());
      },

      /**
       * Reads again a configuration replaced outside the store (an upgrade wrote it), and shows it as
       * `replaceDocument` does: the app opens its first dashboard.
       *
       * @returns What was found.
       * @example await config.loadReplaced();
       */
      async loadReplaced(): Promise<TConfigLoad> {
        const found = await this.loadForSession();
        if (found.kind === 'loaded') patchState(store, { replaced: store.replaced() + 1 });
        return found;
      },

      replaceDocument,

      /**
       * Ends the template mode (CF-A1): what waits for the template is saved first, then the admin's profile comes back
       * as it is kept, and the app opens its first dashboard. When the profile cannot be read, KIP stays on the
       * template.
       *
       * @param options `save`: false to drop what waits for the template instead, as it can no longer be saved (CF-G2).
       *   `opensFirst`: false when the caller takes the admin elsewhere, as Done does.
       * @returns What was found of the profile; null out of the template mode.
       * @example await config.doneEditing({ opensFirst: false });
       */
      async doneEditing({ save = true, opensFirst = true }: { save?: boolean; opensFirst?: boolean } = {}): Promise<TConfigLoad | null> {
        const editing = store.editing();
        if (!editing) return null;
        if (save) await store._writer.flushNow();
        else store._writer.discard(templateAt(editing.id));
        const before = store.status();
        const found = await (opensFirst ? this.loadReplaced() : this.loadForSession());
        if (found.kind !== 'loaded') {
          patchState(store, { status: before });
          store._writer.setActive(before === 'ready');
        }
        return found;
      },

      /**
       * Starts fresh (CF-G7): all the profiles are replaced by one, "My profile", made from the starting configuration:
       * on the server, the admin's template when there is one, else KIP's blank configuration; in this browser, the
       * blank one. Nothing is kept of them.
       *
       * @param quiet A failed save is not told: the caller tries again.
       * @returns True once it is saved and shown.
       * @example await config.startFresh(true);
       */
      async startFresh(quiet = false): Promise<boolean> {
        if (!store.access().canReplace) {
          store._toast.error(READ_ONLY_SAVE_MESSAGE);
          return false;
        }
        const document = await startingDocument();
        const { id, entries } = freshProfiles(document);
        return saved(await store._writer.profiles().replaceAll(entries, id), document, { id, name: DEFAULT_PROFILE_NAME }, quiet);
      },

      /**
       * Shows the starting configuration without saving it: a read-only session whose own cannot be used.
       *
       * @example await config.visitFresh();
       */
      async visitFresh(): Promise<void> {
        load(withStartingDashboard(await starting(true)));
      },

      /**
       * Replaces the configuration with KIP's demo one.
       *
       * @returns True once it is saved and shown.
       * @example await config.loadDemo();
       */
      loadDemo(): Promise<boolean> {
        return replaceDocument(demoConfig());
      },

      /**
       * Changes settings. They apply at once; those whose value really changes are saved.
       *
       * @param changes The settings to change. An invalid value is ignored, one out of bounds is brought back.
       * @example config.setSettings({ splitShellWidth: 0.4 });
       */
      setSettings(changes: Partial<IKipSettings>): void {
        const current = store.settings();
        const next = normalizeSettings(changes, current);
        const changed = (Object.keys(next) as TSettingKey[]).filter(key => !isEqual(next[key], current[key]));
        if (changed.length === 0) return;
        patchState(store, { settings: next });
        const loadedFor = identity();
        const at = location();
        if (at) store._writer.queue(changed.map(key => ({ key, value: next[key], identity: loadedFor, location: at })));
      },

      /**
       * Adds a dashboard at the end, and saves it.
       *
       * @param dashboard The new dashboard.
       * @example config.addDashboard(emptyDashboard('Dashboard 2'));
       */
      addDashboard(dashboard: Dashboard): void {
        changeDashboards(addDashboard(store.dashboards(), dashboard));
      },

      /**
       * Changes a dashboard's options (name, icon, split shell), and saves them.
       *
       * @param id The dashboard.
       * @param options The options to change.
       * @example config.updateDashboard(id, { name: 'Helm' });
       */
      updateDashboard(id: string, options: TDashboardOptions): void {
        changeDashboards(updateDashboard(store.dashboards(), id, options));
      },

      /**
       * Removes a dashboard, and saves it. The last one is replaced by an empty one.
       *
       * @param id The dashboard.
       * @example config.removeDashboard(id);
       */
      removeDashboard(id: string): void {
        changeDashboards(removeDashboard(store.dashboards(), id));
      },

      /**
       * Moves a dashboard to another position, and saves it.
       *
       * @param id The dashboard.
       * @param to Its new position.
       * @example config.moveDashboard(id, 0);
       */
      moveDashboard(id: string, to: number): void {
        changeDashboards(moveDashboard(store.dashboards(), id, to));
      },

      /**
       * Saves the widgets of a dashboard, as one edit. Nothing is saved when they are the same.
       *
       * @param id The dashboard.
       * @param widgets Its widgets, kept as given: they must not change afterwards.
       * @example config.saveLayout(id, cloneDeep(grid.save(false, false)));
       */
      saveLayout(id: string, widgets: NgGridStackWidget[]): void {
        changeDashboards(saveLayout(store.dashboards(), id, widgets));
      },

      /**
       * Turns the path check in the widget options off or on, until KIP reloads.
       *
       * @param disable True to turn it off.
       * @example config.setDisablePathValidation(true);
       */
      setDisablePathValidation(disable: boolean): void {
        patchState(store, { disablePathValidation: disable });
      }
    };
  }),
  withFeature(store => withProfiles(store)),
  withFeature(store => withTemplates(store)),
  withFeature(store => withUpgrade(store)),
  withHooks({
    onInit(store) {
      // A save refused because what KIP shows changed on another device: KIP takes it as it is now. Another
      // profile's changes were dropped with it, and the one KIP shows goes on.
      effect(() => {
        if (store._writer.conflicts() === 0) return;
        const conflicted = store._writer.conflictedEntries();
        untracked(() => {
          const editing = store.editing();
          const shown = shownAt(editing, store.profile());
          const isShown = ({ collection, id }: IEntryLocation): boolean => !!shown && collection === shown.collection && id === shown.id;
          const others = conflicted.filter(entry => entry.collection === PROFILES_KEY && !isShown(entry));
          if (others.length > 0) {
            tellOtherProfile(store.profiles()?.find(({ id }) => id === others[0].id)?.name);
          }
          if (conflicted.some(entry => entry.collection === TEMPLATES_KEY)) void store.refreshTemplates();
          if (!conflicted.some(isShown)) return;
          if (editing) {
            void reloadTemplate(editing);
            return;
          }
          const profile = store.profile();
          if (profile) void reloadProfile(profile);
        });
      });

      /** The changes of a profile that KIP does not show were refused: they are lost, and the user is told. */
      const tellOtherProfile = (name: string | undefined): void => {
        store._toast.error(otherProfileConflict(name));
        void store.refreshProfiles();
      };

      /** The open profile changed elsewhere: KIP shows it as it is now, unless the user opened something else meanwhile. */
      const reloadProfile = async (profile: IEntryRef): Promise<void> => {
        const found = await store._reloadProfile(profile.id);
        if (!found) {
          tellOtherProfile(profileName(profile.name));
        } else if (found.kind === 'loaded') {
          store._toast.error(conflictMessage(profileName(profile.name)));
        } else if (found.kind === 'unusable') {
          // The start of the next session asks what to do.
          console.error('[Config Service] The profile changed on another device cannot be used', found.why);
          store._toast.error(PROFILE_UNUSABLE_MESSAGE);
        } else {
          // The next change meets the conflict again if it lasts.
          store._toast.error(CONFLICT_NOT_READ_MESSAGE);
        }
      };

      /** The template being edited changed elsewhere: KIP shows it as it is now, or gives the profile back. */
      const reloadTemplate = async (editing: IEntryRef): Promise<void> => {
        const template = editableTemplate(await store._writer.templates().read(editing.id));
        // Done meanwhile: the profile is back, and stays.
        if (store.editing()?.id !== editing.id) return;
        if (template) {
          store.load(template, store.profile(), editing);
          store._toast.error(TEMPLATE_CONFLICT_MESSAGE);
          return;
        }
        const found = await store.doneEditing();
        store._toast.error(found?.kind === 'loaded' ? TEMPLATE_GONE_MESSAGE : PROFILE_NOT_READ_MESSAGE);
      };

      // Admin rights lost in the template mode (CF-G2): the admin gets the profile back at once; what waited for the
      // template can no longer be saved.
      let leaving = false;
      effect(() => {
        if (!store.editing() || store.access().canWriteGlobal || leaving) return;
        leaving = true;
        untracked(() => {
          void store.doneEditing({ save: false }).then(found => {
            store._toast.error(found?.kind === 'loaded' ? TEMPLATE_RIGHTS_LOST_MESSAGE : PROFILE_NOT_READ_MESSAGE);
          }).finally(() => { leaving = false; });
        });
      });
    }
  })
);

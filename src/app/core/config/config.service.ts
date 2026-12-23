import { computed, effect, inject, untracked } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import type { NgGridStackWidget } from 'gridstack/dist/angular';
import { isEqual, omit } from 'lodash-es';
import { AuthenticationService } from '../session/authentication.service';
import type { IAppConfig, IConfig } from '../interfaces/app-settings.interfaces';
import { ApplicationDataApiClientService, type IJsonPatchOperation } from '../services/application-data-api-client.service';
import { ToastService } from '../services/toast.service';
import type { Dashboard } from '../services/dashboard.service';
import { isKipConfiguration, LATEST_CONFIG_VERSION, NOT_A_CONFIGURATION_MESSAGE, READ_ONLY_SAVE_MESSAGE, whyUnusable } from './config-file';
import type { TConfigStorage } from './config-access';
import { blankConfig, loadFromBrowser, loadFromServer, loadReadOnly, startingConfig, TConfigLoad } from './config-loader';
import { DemoAppConfig, DemoDashboardsConfig, DemoThemeConfig } from '../../../default-config/config.demo.const';
import { DEFAULT_SETTINGS, IKipSettings, normalizeSettings, settingsOf, TSettingKey } from './config-settings';
import { ConfigWriterService } from './config-writer.service';
import {
  addDashboard, blankDashboard, IDashboardsChange, moveDashboard, removeDashboard, saveLayout, TDashboardOptions, updateDashboard,
  withStartingDashboard
} from './config-dashboards';

const CONFLICT_MESSAGE = 'Your configuration changed on another device: KIP now shows it as it is there.';
const CONFLICT_NOT_READ_MESSAGE = 'Your configuration changed on another device and could not be read again: your last change is not saved.';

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
   * Counts the configurations that replaced the whole one: the app shows the first dashboard of each. A counter, not
   * `document`: a configuration read again after a conflict changes `document` too, and must not move the user.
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
    settings: DEFAULT_SETTINGS, dashboards: [blankDashboard()], dashboardsInFile: 'absent', disablePathValidation: false, status: 'loading', loadedFor: null, document: null, replaced: 0
  }),
  withProps(() => {
    const writer = inject(ConfigWriterService);
    return {
      _writer: writer,
      _auth: inject(AuthenticationService),
      _client: inject(ApplicationDataApiClientService),
      _toast: inject(ToastService),
      /** What the session may do with the configuration. */
      access: writer.access,
      /** Changes not saved yet. */
      pendingWrites: writer.pendingWrites,
      /** Why the last save failed, until one succeeds. */
      lastError: writer.lastError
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
    const loaders: Record<TConfigStorage, () => Promise<TConfigLoad>> = {
      server: () => loadFromServer(store._client),
      'server-read-only': () => loadReadOnly(store._client),
      browser: () => loadFromBrowser(store._client, store._auth.session().kind === 'anonymous')
    };
    // A refused or failed replace: nothing was saved.
    const tell = (message: string): void => { store._toast.show(message, 0, false, 'problem'); };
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
      store._writer.queueDashboards({ patch, dashboards: change.dashboards, identity: identity() });
    };

    /**
     * Takes a whole configuration. Missing or invalid settings have their default, a configuration without
     * settings included; nothing is written. An older configuration waits for its upgrade, and
     * nothing is saved meanwhile. One read before the first session check answered (this browser's) belongs
     * to no identity yet.
     *
     * @param loaded The configuration.
     * @example config.load(document);
     */
    const load = (loaded: IConfig): void => {
      const document = loaded.app ? loaded : { ...loaded, app: { configVersion: LATEST_CONFIG_VERSION } as IAppConfig };
      const status: TConfigStatus = document.app?.configVersion === LATEST_CONFIG_VERSION ? 'ready' : 'upgrade-required';
      const loadedFor = store._auth.session().kind === 'unknown' ? null : store._auth.identity();
      const list = Array.isArray(document.dashboards) ? document.dashboards : null;
      const dashboardsInFile = list === null ? 'absent' : list.length > 0 ? 'saved' : 'empty';
      // Nothing is written at load: a file without dashboards shows a blank one until the first change. The same
      // dashboards read again keep their reference: nothing that shows them starts over.
      const read = withStartingDashboard(document).dashboards;
      const dashboards = isEqual(read, store.dashboards()) ? store.dashboards() : read;
      // Changes made on the configuration this one replaces are dropped with it.
      store._writer.discard();
      patchState(store, { settings: settingsOf(document.app, document.theme), dashboards, dashboardsInFile, status, loadedFor, document });
      store._writer.setActive(status === 'ready');
    };

    /**
     * Replaces the whole configuration where the session's access says, then shows it: everything follows through
     * its signals, without reloading KIP, and the app opens its first dashboard. The changes not saved yet are
     * dropped first. Refused, and told, for read-only access and for what is not a whole configuration; a failed
     * save is told too, and the configuration shown stays.
     *
     * @param document The new configuration.
     * @param quiet A failed save is not told: the caller tries again.
     * @param replaced What it takes the place of, to keep a copy of.
     * @returns True once it is saved and shown.
     * @example await config.replaceDocument(restored);
     */
    const replaceDocument = async (document: IConfig, quiet = false, replaced?: unknown): Promise<boolean> => {
      if (!store.access().canReplace) {
        tell(READ_ONLY_SAVE_MESSAGE);
        return false;
      }
      if (!isKipConfiguration(document)) {
        tell(NOT_A_CONFIGURATION_MESSAGE);
        return false;
      }
      // Such as the copy kept of one: saved, it would stop KIP at its next start (R4).
      const unusable = whyUnusable(document);
      if (unusable) {
        tell(unusable);
        return false;
      }
      const result = await store._writer.replace(document, replaced);
      if (!result.ok) {
        // The session is over: its user is gone, and the next one asked for nothing.
        if (!quiet && result.error.reason !== 'cancelled') tell(`Configuration not saved: ${result.error.message}`);
        return false;
      }
      load(document);
      patchState(store, { replaced: store.replaced() + 1 });
      return true;
    };

    return {
      load,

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
        const found = await loaders[store.access().storage]();
        if (found.kind !== 'loaded') return found;
        const why = whyUnusable(found.document);
        if (why) return { kind: 'unusable', why, document: found.document };
        load(found.document);
        return found;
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

      /**
       * The configuration a user, device or browser starts from: the admin's template, else KIP's blank one.
       *
       * @returns A configuration of its own.
       * @example await config.replaceDocument(await config.startingConfig());
       */
      startingConfig(): Promise<IConfig> {
        return startingConfig(store._client);
      },

      replaceDocument,

      /**
       * Starts again from the starting configuration: on the server, the admin's template when there is one, else
       * KIP's blank configuration; in this browser, the blank one.
       *
       * @param quiet A failed save is not told: the caller tries again.
       * @param replaced What it takes the place of, to keep a copy of.
       * @returns True once it is saved and shown.
       * @example await config.resetConfiguration();
       */
      async resetConfiguration(quiet = false, replaced?: unknown): Promise<boolean> {
        // This browser does not read the admin's template: it starts from KIP's blank configuration (C1).
        return replaceDocument(store.access().storage === 'browser' ? blankConfig() : await startingConfig(store._client), quiet, replaced);
      },

      /**
       * Shows the starting configuration without saving it: a read-only session whose own cannot be used.
       *
       * @example await config.visitFresh();
       */
      async visitFresh(): Promise<void> {
        load(await startingConfig(store._client));
      },

      /**
       * Replaces the configuration with KIP's demo one.
       *
       * @returns True once it is saved and shown.
       * @example await config.loadDemo();
       */
      loadDemo(): Promise<boolean> {
        return replaceDocument(structuredClone({ app: DemoAppConfig, dashboards: DemoDashboardsConfig, theme: DemoThemeConfig }));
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
        store._writer.queue(changed.map(key => ({ key, value: next[key], identity: loadedFor })));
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
  withHooks({
    onInit(store) {
      // A save refused because the file changed on another device: KIP takes the configuration as it is now.
      effect(() => {
        if (store._writer.conflicts() === 0) return;
        untracked(() => {
          const before = store.status();
          void store.loadForSession().then(found => {
            if (found.kind === 'loaded') {
              store._toast.show(CONFLICT_MESSAGE, 0, false, 'issue');
              return;
            }
            if (found.kind === 'unusable') {
              // Nothing more is written into it (R4): the start of the next session asks what to do.
              patchState(store, { status: before });
              store._toast.show(`${found.why} It changed on another device: your changes here are no longer saved. Reload KIP.`, 0, false, 'problem');
              return;
            }
            // Not read: KIP keeps what it shows and saves again; the next change meets the conflict again if it lasts.
            patchState(store, { status: before });
            store._writer.setActive(before === 'ready');
            store._toast.show(CONFLICT_NOT_READ_MESSAGE, 0, false, 'problem');
          });
        });
      });
    }
  })
);

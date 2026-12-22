import { inject, Injector } from '@angular/core';
import { patchState, signalStore, withMethods, withProps, withState } from '@ngrx/signals';
import { isEqual } from 'lodash-es';
import { AuthenticationService } from '../session/authentication.service';
import type { IAppConfig, IConfig } from '../interfaces/app-settings.interfaces';
import { ApplicationDataApiClientService } from '../services/application-data-api-client.service';
import { ToastService } from '../services/toast.service';
import { isKipConfiguration, LATEST_CONFIG_VERSION, NOT_A_CONFIGURATION_MESSAGE, READ_ONLY_SAVE_MESSAGE } from './config-file';
import type { TConfigStorage } from './config-access';
import { loadFromBrowser, loadFromServer, loadReadOnly, startingConfig, TConfigLoad } from './config-loader';
import { DEFAULT_SETTINGS, IKipSettings, normalizeSettings, settingsOf, TSettingKey } from './config-settings';
import { ConfigWriterService } from './config-writer.service';

/** `loading`: no configuration yet. `upgrade-required`: an older one, nothing is saved until it is upgraded. */
export type TConfigStatus = 'loading' | 'upgrade-required' | 'ready';

interface IConfigState {
  settings: IKipSettings;
  /** Not saved: lasts until KIP reloads. Turns off the path check in the widget options. */
  disablePathValidation: boolean;
  status: TConfigStatus;
  /** The identity the configuration was loaded for: its operations are saved for that identity only. Null before the session is known. */
  loadedFor: string | null;
  /**
   * The whole configuration as loaded. Its dashboards and datasets are read from here by `SettingsService`
   * until they move into this store.
   */
  document: IConfig | null;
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
  { providedIn: 'root' },
  withState<IConfigState>({ settings: DEFAULT_SETTINGS, disablePathValidation: false, status: 'loading', loadedFor: null, document: null }),
  withProps(() => {
    const writer = inject(ConfigWriterService);
    return {
      _writer: writer,
      _auth: inject(AuthenticationService),
      _client: inject(ApplicationDataApiClientService),
      // ToastService needs SoundService, which reads the settings: it is taken when a message is shown.
      _injector: inject(Injector),
      /** What the session may do with the configuration. */
      access: writer.access,
      /** Changes not saved yet. */
      pendingWrites: writer.pendingWrites,
      /** Why the last save failed, until one succeeds. */
      lastError: writer.lastError
    };
  }),
  withMethods(store => {
    const loaders: Record<TConfigStorage, () => Promise<TConfigLoad>> = {
      server: () => loadFromServer(store._client),
      'server-read-only': () => loadReadOnly(store._client),
      browser: () => loadFromBrowser(store._client, store._auth.session().kind === 'anonymous')
    };
    const tell = (message: string): void => { store._injector.get(ToastService).show(message, 0, false, 'issue'); };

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
      patchState(store, { settings: settingsOf(document.app, document.theme), status, loadedFor, document });
      store._writer.setActive(status === 'ready');
    };

    return {
      load,

      /**
       * Reads the configuration where the session's access says, and takes it: the user's or device's on the
       * server, a read-only one with its fallbacks, or this browser's. It can be called again for another session.
       *
       * @returns What was found; on `missing` or `error` the store keeps waiting.
       * @example const found = await config.loadForSession(); if (found.kind === 'missing') askFirstStartQuestions();
       */
      async loadForSession(): Promise<TConfigLoad> {
        patchState(store, { status: 'loading' });
        store._writer.setActive(false);
        const found = await loaders[store.access().storage]();
        if (found.kind === 'loaded') load(found.document);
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

      /**
       * Replaces the whole configuration where the session's access says. The settings changes not saved yet are
       * dropped first. Refused, and told, for read-only access and for what is not a whole configuration; a
       * failed save is told too.
       *
       * @param document The new configuration.
       * @returns True once it is saved; KIP then reloads to start with it.
       * @example if (await config.replaceDocument(demo)) settings.reloadApp();
       */
      async replaceDocument(document: IConfig): Promise<boolean> {
        if (!store.access().canReplace) {
          tell(READ_ONLY_SAVE_MESSAGE);
          return false;
        }
        if (!isKipConfiguration(document)) {
          tell(NOT_A_CONFIGURATION_MESSAGE);
          return false;
        }
        const result = await store._writer.replace(document);
        if (!result.ok) tell(`Configuration not saved: ${result.error.message}`);
        return result.ok;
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
        const identity = store.loadedFor() ?? store._auth.identity();
        store._writer.queue(changed.map(key => ({ key, value: next[key], identity })));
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
  })
);

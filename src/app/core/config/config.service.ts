import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withProps, withState } from '@ngrx/signals';
import { isEqual } from 'lodash-es';
import { AuthenticationService } from '../session/authentication.service';
import type { IAppConfig, IThemeConfig } from '../interfaces/app-settings.interfaces';
import { LATEST_CONFIG_VERSION } from './config-file';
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
  withState<IConfigState>({ settings: DEFAULT_SETTINGS, disablePathValidation: false, status: 'loading', loadedFor: null }),
  withProps(() => {
    const writer = inject(ConfigWriterService);
    return {
      _writer: writer,
      _auth: inject(AuthenticationService),
      /** What the session may do with the configuration. */
      access: writer.access,
      /** Changes not saved yet. */
      pendingWrites: writer.pendingWrites,
      /** Why the last save failed, until one succeeds. */
      lastError: writer.lastError
    };
  }),
  withMethods(store => ({
    /**
     * Takes a configuration read for the current session. Missing or invalid settings have their default;
     * nothing is written. An older configuration waits for its upgrade, and nothing is saved meanwhile.
     *
     * @param app The configuration's `app` part, or null.
     * @param theme The configuration's `theme` part, or null.
     * @example config.load(config.app, config.theme);
     */
    load(app: IAppConfig | null | undefined, theme: IThemeConfig | null | undefined): void {
      const status: TConfigStatus = app?.configVersion === LATEST_CONFIG_VERSION ? 'ready' : 'upgrade-required';
      // Read before the first session check answered (this browser's configuration): it belongs to no identity yet.
      const loadedFor = store._auth.session().kind === 'unknown' ? null : store._auth.identity();
      patchState(store, { settings: settingsOf(app, theme), status, loadedFor });
      store._writer.setActive(status === 'ready');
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
     * Drops the settings changes not saved yet: the whole configuration is about to be replaced.
     *
     * @example config.discardPendingWrites(); localStorage.setItem('appConfig', JSON.stringify(demo.app));
     */
    discardPendingWrites(): void {
      store._writer.discard();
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
  }))
);

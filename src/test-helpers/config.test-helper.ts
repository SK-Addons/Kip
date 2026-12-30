import { computed, signal, Signal, WritableSignal } from '@angular/core';
import { vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_SETTINGS, IKipSettings, TSettingKey } from '../app/core/config/config-settings';
import { ConfigService, type TConfigStatus } from '../app/core/config/config.service';
import { LATEST_CONFIG_VERSION } from '../app/core/config/config-file';
import type { IAppConfig, INotificationConfig } from '../app/core/interfaces/app-settings.interfaces';
import type { Dashboard } from '../app/core/dashboard/dashboard.service';
import { BROWSER_PROFILE_PREFIX, BROWSER_PROFILES_KEY } from '../app/core/config/config-entries';

/** The part of `ConfigService` that the settings' consumers use, for tests. */
export interface IFakeConfigService {
  /** All the settings, and one signal per setting, as the store gives them. */
  settings: Signal<IKipSettings> & { [K in TSettingKey]: Signal<IKipSettings[K]> };
  /** Ten empty dashboards, unless the test sets others. */
  dashboards: WritableSignal<Dashboard[]>;
  status: WritableSignal<TConfigStatus>;
  disablePathValidation: WritableSignal<boolean>;
  setDisablePathValidation: Mock<(disable: boolean) => void>;
  /** Applies the changes at once, as the store does; nothing is saved. */
  setSettings: Mock<(changes: Partial<IKipSettings>) => void>;
}

/**
 * A `ConfigService` for tests: the default settings with the ones given, changed through `setSettings`.
 *
 * @param initial Settings that differ from the defaults.
 * @returns The fake, to provide as `{ provide: ConfigService, useValue: config }`.
 * @example const config = fakeConfigService({ autoNightMode: true }); config.setSettings({ redNightMode: true });
 */
export function fakeConfigService(initial: Partial<IKipSettings> = {}): IFakeConfigService {
  const state = signal<IKipSettings>({ ...DEFAULT_SETTINGS, ...initial });
  const perSetting = Object.fromEntries(
    (Object.keys(DEFAULT_SETTINGS) as TSettingKey[]).map(key => [key, computed(() => state()[key])])
  ) as { [K in TSettingKey]: Signal<IKipSettings[K]> };
  const settings: IFakeConfigService['settings'] = Object.assign(computed(() => state()), perSetting);
  const disablePathValidation = signal(false);
  return {
    settings,
    dashboards: signal(Array.from({ length: 10 }, (_, index) => ({ id: `dashboard-${index}`, configuration: [] }))),
    status: signal<TConfigStatus>('ready'),
    disablePathValidation,
    setDisablePathValidation: vi.fn((disable: boolean) => disablePathValidation.set(disable)),
    setSettings: vi.fn((changes: Partial<IKipSettings>) => state.update(current => ({ ...current, ...changes })))
  };
}

/**
 * Changes notification settings, as the Options page does: the others stay.
 *
 * @param config The fake of the test.
 * @param changes The settings to change, those of `sound` one by one too.
 * @example changeNotificationConfig(config, { disableNotifications: true, sound: { muteEmergency: true } });
 */
export function changeNotificationConfig(
  config: IFakeConfigService, { sound, ...rest }: Partial<Omit<INotificationConfig, 'sound'>> & { sound?: Partial<INotificationConfig['sound']> }
): void {
  const current = config.settings.notificationConfig();
  config.setSettings({ notificationConfig: { ...current, ...rest, sound: { ...current.sound, ...sound } } });
}

/**
 * Loads dashboards into the real `ConfigService`, as a configuration read at startup.
 *
 * @param dashboards The dashboards.
 * @param config The store, when it is not the test module's.
 * @example loadDashboards([{ id: 'a', configuration: [] }]);
 */
export function loadDashboards(dashboards: Dashboard[], config = TestBed.inject(ConfigService)): void {
  config.load({ app: { configVersion: LATEST_CONFIG_VERSION } as IAppConfig, theme: null, dashboards });
}

/**
 * Keeps profiles in this browser, as KIP keeps them: an index key, and one key per profile.
 *
 * @param file The profiles, and the open one.
 * @example keepBrowserProfiles({ activeProfile: 'p-1', profiles: { 'p-1': profile } });
 */
export function keepBrowserProfiles(file: { activeProfile?: string; profiles?: Record<string, object> }): void {
  const ids = Object.keys(file.profiles ?? {});
  localStorage.setItem(BROWSER_PROFILES_KEY, JSON.stringify({ ...(file.activeProfile !== undefined && { activeProfile: file.activeProfile }), ids }));
  for (const id of ids) localStorage.setItem(`${BROWSER_PROFILE_PREFIX}${id}`, JSON.stringify(file.profiles![id]));
}

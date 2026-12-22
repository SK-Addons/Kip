import { computed, signal, Signal, WritableSignal } from '@angular/core';
import { vi, type Mock } from 'vitest';
import { DEFAULT_SETTINGS, IKipSettings, TSettingKey } from '../app/core/config/config-settings';

/** The part of `ConfigService` that the settings' consumers use, for tests. */
export interface IFakeConfigService {
  /** All the settings, and one signal per setting, as the store gives them. */
  settings: Signal<IKipSettings> & { [K in TSettingKey]: Signal<IKipSettings[K]> };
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
    disablePathValidation,
    setDisablePathValidation: vi.fn((disable: boolean) => disablePathValidation.set(disable)),
    setSettings: vi.fn((changes: Partial<IKipSettings>) => state.update(current => ({ ...current, ...changes })))
  };
}

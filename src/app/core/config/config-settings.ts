import type { IAppConfig, INotificationConfig, IThemeConfig, THistoryProviderChoice, WidgetTitleSize } from '../interfaces/app-settings.interfaces';
import { WIDGET_TITLE_SIZES } from '../interfaces/app-settings.interfaces';
import type { IUnitDefaults } from '../services/units.service';
import { DefaultAppConfig, DefaultThemeConfig } from '../../../default-config/config.blank.const';

/**
 * KIP's settings as the app uses them: flat and complete, the theme included. The configuration file keeps
 * them in another shape (`app`, `theme`); `settingPath()` says where each one is saved.
 */
export interface IKipSettings {
  autoNightMode: boolean;
  redNightMode: boolean;
  nightModeBrightness: number;
  isRemoteControl: boolean;
  instanceName: string;
  unitDefaults: IUnitDefaults;
  notificationConfig: INotificationConfig;
  splitShellEnabled: boolean;
  splitShellSide: 'left' | 'right';
  splitShellSwipeDisabled: boolean;
  /** Share of the screen the dashboard takes beside the chartplotter, from 0.1 to 0.9. */
  splitShellWidth: number;
  widgetHistoryDisabled: boolean;
  historyProvider: THistoryProviderChoice;
  wakeLockDisabled: boolean;
  /** Not set until the user chooses: the titles then have `DEFAULT_WIDGET_TITLE_SIZE`. */
  widgetTitleSize: WidgetTitleSize | undefined;
  themeName: string;
}

export type TSettingKey = keyof IKipSettings;

/** The settings of a configuration that has none saved: KIP's blank configuration. */
export const DEFAULT_SETTINGS: Readonly<IKipSettings> = {
  autoNightMode: DefaultAppConfig.autoNightMode,
  redNightMode: DefaultAppConfig.redNightMode,
  nightModeBrightness: DefaultAppConfig.nightModeBrightness,
  isRemoteControl: DefaultAppConfig.isRemoteControl,
  instanceName: DefaultAppConfig.instanceName,
  unitDefaults: DefaultAppConfig.unitDefaults,
  notificationConfig: DefaultAppConfig.notificationConfig,
  splitShellEnabled: DefaultAppConfig.splitShellEnabled ?? true,
  splitShellSide: DefaultAppConfig.splitShellSide ?? 'left',
  splitShellSwipeDisabled: DefaultAppConfig.splitShellSwipeDisabled ?? false,
  splitShellWidth: DefaultAppConfig.splitShellWidth ?? 0.5,
  widgetHistoryDisabled: false,
  historyProvider: 'kip',
  wakeLockDisabled: DefaultAppConfig.wakeLockDisabled ?? false,
  widgetTitleSize: undefined,
  themeName: DefaultThemeConfig.themeName
};

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isObject = (value: unknown): value is object => !!value && typeof value === 'object' && !Array.isArray(value);

/** Each setting's check, and its fix for a value out of bounds. A value that fails the check keeps the default. */
const RULES: { [K in TSettingKey]: (value: unknown) => IKipSettings[K] | undefined } = {
  autoNightMode: value => isBoolean(value) ? value : undefined,
  redNightMode: value => isBoolean(value) ? value : undefined,
  nightModeBrightness: value => isNumber(value) ? Math.min(1, Math.max(0, value)) : undefined,
  isRemoteControl: value => isBoolean(value) ? value : undefined,
  instanceName: value => isString(value) ? value : undefined,
  unitDefaults: value => isObject(value) ? value as IUnitDefaults : undefined,
  notificationConfig: value => isObject(value) ? value as INotificationConfig : undefined,
  splitShellEnabled: value => isBoolean(value) ? value : undefined,
  splitShellSide: value => value === 'left' || value === 'right' ? value : undefined,
  splitShellSwipeDisabled: value => isBoolean(value) ? value : undefined,
  splitShellWidth: value => isNumber(value) ? Math.min(0.9, Math.max(0.1, value)) : undefined,
  widgetHistoryDisabled: value => isBoolean(value) ? value : undefined,
  historyProvider: value => value === 'kip' || value === 'default' ? value : undefined,
  wakeLockDisabled: value => isBoolean(value) ? value : undefined,
  widgetTitleSize: value => WIDGET_TITLE_SIZES.find(size => size === value),
  themeName: value => isString(value) ? value : undefined
};

/**
 * Settings to use, from what was read or asked: each valid value, else the base's.
 *
 * @param values Values read from a configuration, or changes asked by the app. Unknown keys are ignored.
 * @param base Values used where `values` has none, or an invalid one.
 * @returns Complete settings.
 * @example normalizeSettings({ ...config.app, themeName: config.theme?.themeName })
 */
export function normalizeSettings(values: Partial<Record<TSettingKey, unknown>>, base: Readonly<IKipSettings> = DEFAULT_SETTINGS): IKipSettings {
  const settings = { ...base };
  for (const key of Object.keys(RULES) as TSettingKey[]) {
    if (!(key in values)) continue;
    const value = RULES[key](values[key]);
    if (value !== undefined || key === 'widgetTitleSize') (settings as Record<TSettingKey, unknown>)[key] = value;
  }
  return settings;
}

/**
 * The settings saved in a configuration.
 *
 * @param app The configuration's `app` part, or null.
 * @param theme The configuration's `theme` part, or null.
 * @returns Complete settings: what is missing or invalid has its default.
 * @example settingsOf(config.app, config.theme)
 */
export function settingsOf(app: IAppConfig | null | undefined, theme: IThemeConfig | null | undefined): IKipSettings {
  return normalizeSettings({ ...(app ?? {}), ...(theme ? { themeName: theme.themeName } : {}) });
}

/**
 * Where a setting is saved, under the configuration's name.
 *
 * @param key The setting.
 * @returns Its JSON Pointer path, such as `/app/nightModeBrightness` or `/theme/themeName`.
 * @example settingPath('themeName') // '/theme/themeName'
 */
export function settingPath(key: TSettingKey): string {
  return key === 'themeName' ? '/theme/themeName' : `/app/${key}`;
}

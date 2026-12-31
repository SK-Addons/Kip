import type { IAppConfig, INotificationConfig, IThemeConfig, THistoryProviderChoice, WidgetTitleSize } from '../interfaces/app-settings.interfaces';
import { WIDGET_TITLE_SIZES } from '../interfaces/app-settings.interfaces';
import type { IUnitDefaults } from '../data/units.service';
import { DefaultAppConfig, DefaultThemeConfig } from '../../../default-config/config.blank.const';

/**
 * KIP's settings as the app uses them: flat and complete, the theme included. The configuration file keeps
 * them in another shape (`app`, `theme`); `settingPath()` says where each one is saved.
 */
export interface IKipSettings {
  autoNightMode: boolean;
  redNightMode: boolean;
  nightModeBrightness: number;
  unitDefaults: IUnitDefaults;
  notificationConfig: INotificationConfig;
  splitShellEnabled: boolean;
  splitShellSide: 'left' | 'right';
  splitShellSwipeDisabled: boolean;
  /** The shortcuts that are a letter work without Ctrl. */
  singleKeyShortcuts: boolean;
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

/** The settings of a configuration that has none saved: KIP's blank configuration's. The `??` only satisfy `IAppConfig`'s optional fields. */
export const DEFAULT_SETTINGS: Readonly<IKipSettings> = {
  autoNightMode: DefaultAppConfig.autoNightMode,
  redNightMode: DefaultAppConfig.redNightMode,
  nightModeBrightness: DefaultAppConfig.nightModeBrightness,
  unitDefaults: DefaultAppConfig.unitDefaults,
  notificationConfig: DefaultAppConfig.notificationConfig,
  splitShellEnabled: DefaultAppConfig.splitShellEnabled ?? true,
  splitShellSide: DefaultAppConfig.splitShellSide ?? 'left',
  splitShellSwipeDisabled: DefaultAppConfig.splitShellSwipeDisabled ?? false,
  singleKeyShortcuts: DefaultAppConfig.singleKeyShortcuts ?? true,
  splitShellWidth: DefaultAppConfig.splitShellWidth ?? 0.5,
  widgetHistoryDisabled: DefaultAppConfig.widgetHistoryDisabled ?? false,
  historyProvider: DefaultAppConfig.historyProvider ?? 'kip',
  wakeLockDisabled: DefaultAppConfig.wakeLockDisabled ?? false,
  // Not the blank configuration's `medium`: a user who has not chosen follows the default title size.
  widgetTitleSize: undefined,
  themeName: DefaultThemeConfig.themeName
};

/** The darkest night mode brightness: below it the screen is black, and its own slider cannot be found again. */
export const MIN_NIGHT_MODE_BRIGHTNESS = 0.05;

type TRule<T> = (value: unknown) => T | undefined;
const bool: TRule<boolean> = value => typeof value === 'boolean' ? value : undefined;
const text: TRule<string> = value => typeof value === 'string' ? value : undefined;
const isObject = (value: unknown): value is object => !!value && typeof value === 'object' && !Array.isArray(value);
/** An object setting: each of its fields that is missing, or not of the default's type, has the default. */
const objectLike = <T extends object>(defaults: T): TRule<T> => value => isObject(value) ? completed(value, defaults) : undefined;
const between = (min: number, max: number): TRule<number> =>
  value => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : undefined;
const oneOf = <T>(...choices: readonly T[]): TRule<T> => value => choices.find(choice => choice === value);

/** An object with what it lacks of the defaults, at every level. Its fields that the defaults do not have stay. */
function completed<T extends object>(value: object, defaults: T): T {
  const result = { ...defaults, ...value } as Record<string, unknown>;
  for (const [key, fallback] of Object.entries(defaults) as [string, unknown][]) {
    const given = result[key];
    if (isObject(fallback)) result[key] = isObject(given) ? completed(given, fallback) : fallback;
    else if (typeof given !== typeof fallback) result[key] = fallback;
  }
  return result as T;
}

/** Each setting's check, and its fix for a value out of bounds. A value that fails the check keeps the default. */
const RULES: { [K in TSettingKey]: TRule<IKipSettings[K]> } = {
  autoNightMode: bool,
  redNightMode: bool,
  nightModeBrightness: between(MIN_NIGHT_MODE_BRIGHTNESS, 1),
  unitDefaults: objectLike(DEFAULT_SETTINGS.unitDefaults),
  notificationConfig: objectLike(DEFAULT_SETTINGS.notificationConfig),
  splitShellEnabled: bool,
  splitShellSide: oneOf('left', 'right'),
  splitShellSwipeDisabled: bool,
  singleKeyShortcuts: bool,
  splitShellWidth: between(0.1, 0.9),
  widgetHistoryDisabled: bool,
  historyProvider: oneOf<THistoryProviderChoice>('kip', 'default'),
  wakeLockDisabled: bool,
  widgetTitleSize: oneOf(...WIDGET_TITLE_SIZES),
  themeName: text
};

/**
 * Settings to use, from what was read or asked: each valid value, else the base's. An incomplete object
 * (`notificationConfig`, `unitDefaults`) is completed with the defaults.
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

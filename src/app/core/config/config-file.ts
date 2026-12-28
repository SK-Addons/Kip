import type { IConfig } from '../interfaces/app-settings.interfaces';

/**
 * Version of the file that holds the shared configurations on the Signal K server (13 is `13.0.0.json`).
 * A format that older KIP versions cannot read needs a new file: they keep using theirs.
 * Local storage has no file concept.
 */
export const CONFIG_FILE_VERSION = 13;
/** The file KIP 3 and 4 use. Read only: its configurations are upgraded into the current file. */
export const PREVIOUS_CONFIG_FILE_VERSION = 11;
/** Current `configVersion` of a saved configuration (app, dashboards, theme). Older ones go through ConfigurationUpgradeService. */
export const LATEST_CONFIG_VERSION = 13;
/** True for the saved configuration versions that KIP can upgrade: 11 (KIP 3) and 12 (KIP 4). */
export function isAutoUpgradable(version: number | undefined): version is number {
  return version === 11 || version === 12;
}
/** Name of the configuration KIP uses on the server, in the user's (or device's) applicationData. */
export const SHARED_CONFIG_NAME = 'default';
/**
 * The messages about saving the configuration where the server does not let it.
 */
export const READ_ONLY_REFUSED_MESSAGE = 'The server no longer lets you save the configuration. Your changes last until KIP reloads.';
export const READ_ONLY_SAVE_MESSAGE = 'Read-only access cannot save a configuration on the server.';
export const NOT_A_CONFIGURATION_MESSAGE = 'This is not a KIP configuration: it needs its settings (app, with configVersion) and dashboards.';

/** Why KIP cannot use the configuration of KIP 2, or of one before. */
export const TOO_OLD_REASON = 'Your configuration comes from a version of KIP that is too old.';
const NOT_KIP_REASON = 'Your saved configuration is not a KIP configuration.';

/**
 * Why KIP cannot use a configuration it read. A missing or invalid setting is not a reason: it takes its default.
 *
 * @param value The configuration read.
 * @returns The reason, in one sentence for the user; null when KIP can use it, or upgrade it.
 * @example const why = whyUnusable(document); if (why) tell(why);
 */
export function whyUnusable(value: unknown): string | null {
  const config = value as Partial<IConfig> | null;
  const isObject = (part: unknown): boolean => !!part && typeof part === 'object' && !Array.isArray(part);
  if (!config || !isObject(config) || (Object.keys(config).length > 0 && !config.app && !config.theme && !Array.isArray(config.dashboards))
    || (Array.isArray(config.dashboards) && !config.dashboards.every(isObject))) {
    return NOT_KIP_REASON;
  }
  const version = config.app?.configVersion;
  if (config.app && typeof version !== 'number') return NOT_KIP_REASON;
  if (version === undefined || version === LATEST_CONFIG_VERSION || isAutoUpgradable(version)) return null;
  return version > LATEST_CONFIG_VERSION
    ? 'Your configuration comes from a newer, unsupported version of KIP.'
    : TOO_OLD_REASON;
}

/**
 * Why KIP refuses to save a value as a whole configuration: not one at all, or one it cannot use (R4). A configuration
 * saved must also be taken at the next start.
 *
 * @param value The configuration to save.
 * @returns The reason, for the user; null when it can be saved.
 * @example const why = whyRefused(upgraded); if (why) skip(why);
 */
export function whyRefused(value: unknown): string | null {
  return isKipConfiguration(value) ? whyUnusable(value) : NOT_A_CONFIGURATION_MESSAGE;
}

/**
 * Whether a value is a whole KIP configuration: its settings with their version, and its dashboards.
 *
 * @param value The value read or uploaded.
 * @param configVersion The version it must have, when it matters.
 * @returns True for a configuration KIP can take whole.
 * @example if (!isKipConfiguration(uploaded)) refuse();
 */
export function isKipConfiguration(value: unknown, configVersion?: number): value is IConfig {
  const config = value as Partial<IConfig> | null;
  if (!config || typeof config !== 'object' || !Array.isArray(config.dashboards)) return false;
  if (config.theme !== undefined && config.theme !== null && typeof config.theme !== 'object') return false;
  const version = config.app?.configVersion;
  return typeof version === 'number' && (configVersion === undefined || version === configVersion);
}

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
/** True for the saved configuration versions that KIP upgrades by itself at startup. */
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

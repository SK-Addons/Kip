import { inject, signal, Service } from '@angular/core';
import { StorageService } from '../storage.service';
import { ConfigService } from '../config.service';
import { CONFIG_FILE_VERSION, isAutoUpgradable, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME } from '../config-file';
import { LocalConfigService } from '../local-config.service';
import { deviceSettingsOf, upgradeConfig } from './upgrade-config.util';
import type { IConfig } from '../../interfaces/app-settings.interfaces';

/** localStorage key that keeps the version 12 configuration as it was before its upgrade: local storage has no files. */
export const LOCAL_V12_BACKUP_KEY = 'configBackupV12';

/**
 * Upgrades saved configurations to the current version (`upgradeConfig()`) and saves them.
 *
 * Shared configurations go from the previous file to the current one, which leaves the originals for the older
 * KIP. The rest of the app only knows the current version.
 */
@Service({ autoProvided: false })
export class ConfigurationUpgradeService {
  private _storage = inject(StorageService);
  private readonly _config = inject(ConfigService);
  private readonly _localConfig = inject(LocalConfigService);

  // Signals/state for UI binding if desired
  public upgrading = signal<boolean>(false);
  public error = signal<string | null>(null);
  public messages = signal<string[]>([]);

  /**
   * Triggers the configuration upgrade flow for local or remote storage.
   *
   * @param {number} version The version of the active configuration: 11 or 12.
   * @returns {Promise<void>} Resolves when the selected upgrade flow has completed.
   *
   * @example
   * await this.upgradeService.runUpgrade(12);
   */
  public async runUpgrade(version: number): Promise<void> {
    this.error.set(null);
    this.upgrading.set(true);
    this.messages.set([]);

    if (this._config.access().storage === 'browser') {
      await this.upgradeBrowserConfig(version);
    } else {
      await this.upgradeSharedConfigs();
    }
  }

  /**
   * Upgrades the shared configurations. On the first start after an update, they come from the previous
   * file, which stays as it is: KIP 4 can still use it. Later, only a configuration imported from an older
   * KIP needs it, and it is converted where it is.
   *
   * KIP reloads only once the active configuration is upgraded: otherwise it would start the same upgrade
   * again, without end.
   */
  private async upgradeSharedConfigs(): Promise<void> {
    const activeKey = `user/${SHARED_CONFIG_NAME}`;
    let activeUpgraded = false;
    try {
      const current = await this._storage.listConfigs(CONFIG_FILE_VERSION);
      const currentKeys = new Set(current.map(item => `${item.scope}/${item.name}`));
      const firstStart = !currentKeys.has(activeKey);
      const sourceFileVersion = firstStart ? PREVIOUS_CONFIG_FILE_VERSION : CONFIG_FILE_VERSION;
      // Another user may have upgraded the global configurations already, and changed them since.
      const found = firstStart
        ? (await this._storage.listConfigs(PREVIOUS_CONFIG_FILE_VERSION)).filter(item => !currentKeys.has(`${item.scope}/${item.name}`))
        : current;
      // The server refuses the global ones from anyone but an administrator: their KIP upgrades them.
      const items = this._config.access().canWriteGlobal ? found : found.filter(item => item.scope !== 'global');

      for (const item of items) {
        const key = `${item.scope}/${item.name}`;
        try {
          const config = await this._storage.getConfig(item.scope, item.name, sourceFileVersion);
          const version = config?.app?.configVersion;
          if (version === LATEST_CONFIG_VERSION) {
            // Another display with the same login was faster: this one only has to reload.
            if (key === activeKey) activeUpgraded = true;
            continue;
          }
          if (!isAutoUpgradable(version)) {
            this.pushMsg(`[Upgrade] ${key}: version ${version} cannot be upgraded. Skipped.`);
            continue;
          }

          this.pushMsg(`[Upgrade] ${key} -> v${LATEST_CONFIG_VERSION}.`);
          await this._storage.setConfig(item.scope, item.name, upgradeConfig(config, message => this.pushMsg(message)), CONFIG_FILE_VERSION);
          if (key === activeKey) {
            activeUpgraded = true;
            this.takeDeviceSettings(config);
          }
        } catch (error) {
          this.pushError(`[Upgrade] Error upgrading ${key}: ${(error as Error).message}`);
        }
      }
    } catch (error) {
      this.pushError('[Upgrade] Error fetching configuration data: ' + (error as Error).message);
    }

    if (!activeUpgraded) {
      this.pushError('[Upgrade] Your configuration was not upgraded and has not changed. Reload KIP to try again.');
      return;
    }
    void this.applyUpgrade();
  }

  /** Upgrades the configuration kept in this browser, which stays as it is when the new one cannot be saved. */
  private async upgradeBrowserConfig(version: number): Promise<void> {
    const config = this._config.document();
    if (!config?.app) {
      this.pushError('[Upgrade] No configuration to upgrade. Reload KIP to try again.');
      return;
    }
    try {
      // Keep the first copy: a second run converts a retry or an imported file, not the configuration KIP 4 left.
      if (version === 12 && localStorage.getItem(LOCAL_V12_BACKUP_KEY) === null) {
        localStorage.setItem(LOCAL_V12_BACKUP_KEY, JSON.stringify(config));
      }
    } catch (error) {
      this.pushError('[Upgrade] Error saving a copy of the configuration: ' + (error as Error).message);
      return;
    }
    if (!await this._config.replaceDocument(upgradeConfig(config, message => this.pushMsg(message)), true)) {
      this.pushError('[Upgrade] Your configuration could not be saved and has not changed. Reload KIP to try again.');
      return;
    }
    this.takeDeviceSettings(config);
    this.upgrading.set(false);
  }

  /**
   * This device takes the name and the Remote Control that the user's configuration held, unless it already has a
   * name (D20): the upgraded configuration no longer holds them, so the user's other devices start without.
   */
  private takeDeviceSettings(config: IConfig): void {
    const device = deviceSettingsOf(config);
    if (device && !this._localConfig.deviceName()) {
      this._localConfig.setDevice(device);
      this.pushMsg(`[Upgrade] This device is now named "${device.deviceName}".`);
    }
  }

  /** KIP takes the upgraded configuration, as it is saved, without reloading, and opens its first dashboard. */
  private async applyUpgrade(): Promise<void> {
    this.pushMsg('[Upgrade] Starting with the upgraded configuration...');
    const found = await this._config.loadReplaced();
    if (found.kind !== 'loaded') {
      this.pushError('[Upgrade] The upgraded configuration could not be read. Reload KIP to try again.');
      return;
    }
    this.upgrading.set(false);
  }

  private pushMsg(msg: string) {
    this.messages.update(list => [...list, msg]);
  }

  private pushError(msg: string) {
    this.error.set(msg);
    this.pushMsg(msg);
  }
}

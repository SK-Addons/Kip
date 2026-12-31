import { inject, signal, Service } from '@angular/core';
import { ConfigService } from '../config.service';
import { LocalConfigService } from '../local-config.service';
import { deviceSettingsOf } from './upgrade-config.util';
import type { IConfig } from '../../interfaces/app-settings.interfaces';

const NOT_UPGRADED = '[Upgrade] Your configuration was not upgraded and has not changed. Restart the app or this device to try again.';
const TEMPLATES_NOT_UPGRADED = '[Upgrade] Global\'s configurations were not all made templates, and yours has not changed. Restart the app or this device to try again.';

/**
 * Runs the upgrade from KIP 3 and 4 that the startup's questions accepted (E9, CF-U1), on its screen: `ConfigService`
 * upgrades and saves, this service shows the steps and gives this device the name its configuration held.
 *
 * @example upgrade.includeTemplates(); await upgrade.runUpgrade();
 */
@Service({ autoProvided: false })
export class ConfigurationUpgradeService {
  private readonly _config = inject(ConfigService);
  private readonly _localConfig = inject(LocalConfigService);

  public readonly upgrading = signal<boolean>(false);
  public readonly error = signal<string | null>(null);
  public readonly messages = signal<string[]>([]);
  /** The admin also accepted to make templates of Global's configurations. */
  private templates = false;

  /**
   * Makes the next upgrade also make templates of Global's configurations (the admin's second question).
   *
   * @example if (await askAboutGlobal()) upgrade.includeTemplates();
   */
  public includeTemplates(): void {
    this.templates = true;
  }

  /**
   * Upgrades the configuration KIP started with, and Global's when the admin accepted it. KIP then shows it, without
   * reloading. Templates come first: when they fail, nothing of the user's changed, and the next start asks again.
   *
   * @returns Once it is done, or has failed (`error()`).
   * @example await this.upgradeService.runUpgrade();
   */
  public async runUpgrade(): Promise<void> {
    this.error.set(null);
    this.upgrading.set(true);
    this.messages.set([]);
    const log = (message: string): void => this.pushMsg(message);

    if (this.templates && await this._config.upgradeTemplates(log) !== 'ok') {
      this.pushError(TEMPLATES_NOT_UPGRADED);
      return;
    }
    this.templates = false;
    const { outcome, inUse } = await this._config.upgradeOwn(log);
    if (outcome !== 'ok') {
      this.pushError(NOT_UPGRADED);
      return;
    }
    if (inUse) this.takeDeviceSettings(inUse);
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

  private pushMsg(msg: string): void {
    this.messages.update(list => [...list, msg]);
  }

  private pushError(msg: string): void {
    this.error.set(msg);
    this.pushMsg(msg);
  }
}

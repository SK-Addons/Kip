import { Injectable, inject } from '@angular/core';

import { IConfig, IAppConfig, IThemeConfig } from "../interfaces/app-settings.interfaces";
import { DefaultAppConfig, DefaultThemeConfig } from '../../../default-config/config.blank.const';
import { DefaultUnitsConfig } from '../../../default-config/config.blank.units.const'
import { DefaultNotificationConfig } from '../../../default-config/config.blank.notification.const';
import { DemoAppConfig, DemoThemeConfig, DemoDashboardsConfig } from '../../../default-config/config.demo.const';

import { LATEST_CONFIG_VERSION } from '../config/config-file';
import { readBrowserConfig } from '../config/config-targets';
import { omit } from 'lodash-es';
import { Dashboard } from './dashboard.service';
import type { TConfigStorage } from '../config/config-access';
import { ConfigService } from '../config/config.service';
import { blankConfig } from '../config/config-loader';


@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  /** The configuration lives in `ConfigService`: this service keeps its whole-configuration actions until they move there. */
  private readonly config = inject(ConfigService);

  /** Where the configuration is read and saved (`session-scenarios.md`, section 3). */
  public get configStorage(): TConfigStorage { return this.config.access().storage; }
  /** The configuration is read from the server: a user or a device was signed in when KIP started. */
  public get configOnServer(): boolean { return this.configStorage !== 'browser'; }

  /**
   * Get configuration from local browser storage rather then in
   * memory running config.
   *
   * @param {string} type Possible choices are: appConfig, dashboardsConfig, themeConfig or older v2 if they are present widgetConfig, layoutConfig, themeConfig, zonesConfig.
   * @return {*}
   * @memberof SettingsService
   */
  public loadConfigFromLocalStorage(type: string) {
    // A missing key returns null; JSON.parse('') would throw, so fall back to the string 'null'
    // which parses to null and triggers the default-loading branch below (the intended behavior).
    let config = JSON.parse(localStorage.getItem(type) ?? 'null');

    if (config === null) {
      console.log(`[AppSettings Service] Error loading ${type} config. Force loading ${type} defaults`);
      switch (type) {
        case "appConfig":
          config = this.getDefaultAppConfig();
          break;

        case "dashboardsConfig":
          config = this.getDefaultDashboardsConfig();
          break;

        case "themeConfig":
          config = this.getDefaultThemeConfig();
          break;

        default:
          console.error(`[AppSettings Service] Invalid ${type} default config requested`);
          break;
      }
    }

    return config;
  }

  // App config - use by Settings Config Component
  public getAppConfig(): IAppConfig {
    return this.buildAppStorageObject();
  }

  public getDashboardConfig(): Dashboard[] {
    return this.config.dashboards();
  }

  public getThemeConfig(): IThemeConfig {
    return this.buildThemeStorageObject();
  }

  //Config manipulation: RAW and SignalK server - used by Settings Config Component
  /**
   * The configuration saved in this browser, when it has dashboards: kept from a time KIP ran
   * without a user or device signed in.
   *
   * @returns The browser configuration, or null when there is none worth keeping.
   * @example if (settings.browserConfig()) { offerToCopyIt(); }
   */
  public browserConfig(): IConfig | null {
    const kept = readBrowserConfig();
    return kept && kept.dashboards.length > 0 ? kept : null;
  }

  /**
   * Saves this browser's configuration as the signed-in user's (or device's) server configuration,
   * then restarts KIP with it. For a first sign-in, when the server has no configuration yet.
   *
   * @example settings.copyBrowserConfigToServer();
   */
  public async copyBrowserConfigToServer(): Promise<void> {
    const config = this.browserConfig();
    if (!config || !this.configOnServer) return;
    await this.replaceAndReload(config);
  }

  /**
   * Replaces the configuration with the default one and restarts KIP: on the server, the admin's default
   * configuration template when there is one, else KIP's blank configuration; in the browser, the blank one.
   * Refused for read-only access.
   *
   * @example settings.resetSettings();
   */
  public async resetSettings(): Promise<void> {
    await this.replaceAndReload(this.configOnServer ? await this.config.startingConfig() : blankConfig());
  }

  /**
   * Replaces the configuration with the demo one, then restarts KIP with it. Refused for read-only access.
   *
   * @example settings.loadDemoConfig();
   */
  public async loadDemoConfig(): Promise<void> {
    await this.replaceAndReload({ app: DemoAppConfig, dashboards: DemoDashboardsConfig, theme: DemoThemeConfig });
  }

  /**
   * Replaces the whole configuration, then restarts KIP with it. KIP reloads only once the configuration is
   * saved: reloading mid-request would leave the previous one in place.
   *
   * @param config The new configuration.
   * @example await settings.replaceAndReload(restored);
   */
  public async replaceAndReload(config: IConfig): Promise<void> {
    // ConfigService tells the user why when it does not save it.
    if (await this.config.replaceDocument(config)) this.reloadApp();
  }

  /**
   * Restarts KIP so a new configuration applies.
   *
   * @param stayOnPage Reload the page KIP shows now (after a sign-in or sign-out) instead of opening
   * the start page.
   * @example settings.reloadApp(true);
   */
  public reloadApp(stayOnPage = false) {
    console.log("[AppSettings Service] Reload app");
    // Prevent hard navigation in unit tests (breaks Karma)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any).__KIP_TEST__) {
      return; // no-op
    }
    if (stayOnPage) {
      location.reload();
    } else {
      location.replace("./");
    }
  }

  // builds config data oject from running data
  private buildAppStorageObject(): IAppConfig {
    // The theme has its own part.
    return { ...omit(this.config.settings(), 'themeName'), configVersion: this.config.document()?.app?.configVersion ?? LATEST_CONFIG_VERSION };
  }

  private buildThemeStorageObject(): IThemeConfig {
    return { themeName: this.config.settings.themeName() };
  }

  // Creates config from defaults and saves to LocalStorage
  private getDefaultAppConfig(): IAppConfig {
    const config: IAppConfig = DefaultAppConfig;
    config.notificationConfig = DefaultNotificationConfig;
    config.unitDefaults = DefaultUnitsConfig;
    config['configVersion'] = LATEST_CONFIG_VERSION;
    localStorage.setItem('appConfig', JSON.stringify(config));
    return config;
  }

  private getDefaultDashboardsConfig(): Dashboard[] {
    const config: Dashboard[] = [];
    localStorage.setItem("dashboardsConfig", JSON.stringify(config));
    return config;
  }

  private getDefaultThemeConfig(): IThemeConfig {
    const config: IThemeConfig = DefaultThemeConfig;
    localStorage.setItem("themeConfig", JSON.stringify(config));
    return config;
  }
}

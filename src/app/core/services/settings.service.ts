import { Injectable, effect, inject, untracked } from '@angular/core';

import { IDatasetServiceDatasetConfig } from './dataset-stream.service';

import { IConfig, IAppConfig, IThemeConfig } from "../interfaces/app-settings.interfaces";
import { DefaultAppConfig, DefaultThemeConfig, defaultConfig } from '../../../default-config/config.blank.const';
import { DefaultUnitsConfig } from '../../../default-config/config.blank.units.const'
import { DefaultNotificationConfig } from '../../../default-config/config.blank.notification.const';
import { DemoAppConfig, DemoThemeConfig, DemoDashboardsConfig } from '../../../default-config/config.demo.const';

import { StorageService, TConfigPart } from './storage.service';
import { LATEST_CONFIG_VERSION } from '../config/config-file';
import { readBrowserConfig } from '../config/config-targets';
import { omit } from 'lodash-es';
import { Dashboard } from './dashboard.service';
import { AuthenticationService } from '../session/authentication.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { TConfigStorage } from '../config/config-access';
import { ConfigService } from '../config/config.service';


@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthenticationService);

  /** The settings live in `ConfigService`; this service keeps the dashboards and datasets until they move there. */
  private readonly config = inject(ConfigService);

  /** Where the configuration is read and saved (`session-scenarios.md`, section 3). */
  public get configStorage(): TConfigStorage { return this.config.access().storage; }
  /** The configuration is read from the server: a user or a device was signed in when KIP started. */
  public get configOnServer(): boolean { return this.configStorage !== 'browser'; }
  private activeConfig: IConfig = { app: null, theme: null, dashboards: [] };

  private _dashboards: Dashboard[] = [];
  private dataSets: IDatasetServiceDatasetConfig[] = [];
  /**
   * Saving waits for a current configuration: none was loaded yet (the server could not be reached, and an empty
   * dashboard list must not replace the saved one), or an older one waits for its upgrade.
   */
  private get savesPaused(): boolean { return this.config.status() !== 'ready'; }

  constructor() {
    // The dashboards and datasets come from the configuration ConfigService loads: already, or later.
    const loaded = untracked(this.config.document);
    if (loaded) this.adopt(loaded);
    effect(() => {
      const document = this.config.document();
      if (document && document !== this.activeConfig) untracked(() => this.adopt(document));
    });

    this.storage.writeRefused$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.onWriteRefused());
  }

  private writeRefusalCheck = false;

  /**
   * The server refused a save. The session is checked again, and the configuration's access follows it:
   * signed out or another identity restarts KIP (`identityChanged$`); rights lowered to read-only keep later
   * changes in memory, and `ConfigWriterService` tells the user.
   */
  private async onWriteRefused(): Promise<void> {
    // Queued saves are refused one after the other: one check answers for all of them.
    if (this.configStorage !== 'server' || this.writeRefusalCheck) return;
    this.writeRefusalCheck = true;
    try {
      await this.auth.refreshLoginStatus({ force: true });
    } finally {
      this.writeRefusalCheck = false;
    }
  }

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

  /** Keeps the dashboards and datasets of the loaded configuration, which `ConfigService` does not hold yet. */
  private adopt(document: IConfig): void {
    this.activeConfig = document;
    this.dataSets = document.app?.dataSets ?? [];
    this._dashboards = document.dashboards ?? [];
  }

  // App config - use by Settings Config Component
  public getAppConfig(): IAppConfig {
    return this.buildAppStorageObject();
  }

  public getDashboardConfig(): Dashboard[] {
    return this.buildDashboardStorageObject();
  }

  public getThemeConfig(): IThemeConfig {
    return this.buildThemeStorageObject();
  }

  public saveDashboards(dashboards: Dashboard[]) {
    if (this.configOnServer) {
      if (this.storage.storageServiceReady$.getValue()) {
        this.patchSharedConfig('Dashboards', dashboards);
      }
    } else {
      this.saveLDashboardsConfigToLocalStorage(dashboards);
    }
    this._dashboards = dashboards;
  }

  // DataSets
  public saveDataSets(dataSets: IDatasetServiceDatasetConfig[]) {
    this.dataSets = dataSets;
    if (this.configOnServer) {
      this.patchSharedConfig('Array<IDatasetDef>', dataSets);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }
  public getDataSets() {
    return this.dataSets;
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
    await this.replaceAndReload(this.configOnServer ? await this.config.startingConfig() : structuredClone(defaultConfig));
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
    return { ...omit(this.config.settings(), 'themeName'), configVersion: this.config.document()?.app?.configVersion ?? LATEST_CONFIG_VERSION, dataSets: this.dataSets };
  }

  private buildDashboardStorageObject() {
    return this._dashboards;
  }

  private buildThemeStorageObject(): IThemeConfig {
    return { themeName: this.config.settings.themeName() };
  }

  private patchSharedConfig(objType: TConfigPart, value: unknown): void {
    // Read-only access keeps changes in memory until KIP reloads.
    if (this.savesPaused || this.configStorage !== 'server') return;
    this.storage.patchConfig(objType, value);
  }

  // Calls build methods and saves to LocalStorage
  private saveAppConfigToLocalStorage() {
    if (this.savesPaused) return;
    console.log("[AppSettings Service] Saving Application config to LocalStorage");
    localStorage.setItem('appConfig', JSON.stringify(this.buildAppStorageObject()));
  }

  private saveLDashboardsConfigToLocalStorage(dashboards: Dashboard[]) {
    if (this.savesPaused) return;
    console.log("[AppSettings Service] Saving Dashboard config to LocalStorage");
    localStorage.setItem('dashboardsConfig', JSON.stringify(dashboards));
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

import { Injectable, computed, inject, Signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Observable, concat, defer, distinctUntilChanged, of } from 'rxjs';

import { IDatasetServiceDatasetConfig } from './dataset-stream.service';
import { IWidget } from '../interfaces/widgets-interface';
import { IUnitDefaults } from './units.service';

import { IConfig, IAppConfig, IThemeConfig, INotificationConfig, WidgetTitleSize, THistoryProviderChoice } from "../interfaces/app-settings.interfaces";
import { DefaultAppConfig, DefaultThemeConfig, defaultConfig } from '../../../default-config/config.blank.const';
import { DefaultUnitsConfig } from '../../../default-config/config.blank.units.const'
import { DefaultNotificationConfig } from '../../../default-config/config.blank.notification.const';
import { DemoAppConfig, DemoThemeConfig, DemoDashboardsConfig } from '../../../default-config/config.demo.const';
import { MatSnackBar } from '@angular/material/snack-bar';

import { StorageService, TConfigPart } from './storage.service';
import { CONFIG_FILE_VERSION, isAutoUpgradable, LATEST_CONFIG_VERSION, READ_ONLY_REFUSED_MESSAGE, READ_ONLY_SAVE_MESSAGE, SHARED_CONFIG_NAME } from '../config/config-file';
import { Dashboard } from './dashboard.service';
import { AuthenticationService } from '../session/authentication.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { configAccessFor, TConfigStorage } from '../config/config-access';
import { ConfigService } from '../config/config.service';
import type { IKipSettings } from '../config/config-settings';


@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private readonly storage = inject(StorageService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly auth = inject(AuthenticationService);

  /** The settings live in `ConfigService`; this service still gives them to the parts not moved to it yet. */
  private readonly config = inject(ConfigService);
  private readonly unitDefaults$ = this.observe('unitDefaults');
  private readonly themeName$ = this.observe('themeName');
  private readonly notificationConfig$ = this.observe('notificationConfig');
  private readonly autoNightMode$ = this.observe('autoNightMode');
  private readonly redNightMode$ = this.observe('redNightMode');
  private readonly isRemoteControl$ = this.observe('isRemoteControl');
  private readonly instanceName$ = this.observe('instanceName');
  private readonly splitShellEnabled$ = this.observe('splitShellEnabled');
  private readonly splitShellSide$ = this.observe('splitShellSide');
  private readonly splitShellSwipeDisabled$ = this.observe('splitShellSwipeDisabled');
  private readonly splitShellWidth$ = this.observe('splitShellWidth');
  private readonly widgetHistoryDisabled$ = this.observe('widgetHistoryDisabled');
  private readonly wakeLockDisabled$ = this.observe('wakeLockDisabled');
  private readonly widgetTitleSize$ = this.observe('widgetTitleSize');
  /** Where this display reads widget history: the KIP provider, or the server's default. */
  public readonly historyProvider = computed(() => this.config.settings().historyProvider);

  /** Where the configuration is read and saved (`session-scenarios.md`, section 3). */
  public configStorage: TConfigStorage = 'browser';
  /** The configuration is read from the server: a user or a device was signed in when KIP started. */
  public get configOnServer(): boolean { return this.configStorage !== 'browser'; }
  private activeConfig: IConfig = { app: null, theme: null, dashboards: [] };

  private widgets: IWidget[] = [];
  private _dashboards: Dashboard[] = [];
  private dataSets: IDatasetServiceDatasetConfig[] = [];
  /** The configuration is older than this KIP: it waits for its upgrade, and nothing is saved meanwhile. */
  public readonly configUpgrade = computed(() => this.config.status() === 'upgrade-required');
  /** True from startup to the reload that ends an automatic upgrade: the running app holds the old configuration and must not save it over the new one. */
  private get savesPaused(): boolean { return isAutoUpgradable(this.configVersion); }
  private configVersion: number | undefined; // store actual config version from config version property in config

  constructor() {
    console.log("[AppSettings Service] Service startup...");
    this.storage.activeConfigFileVersion = CONFIG_FILE_VERSION;

    if (!window.localStorage) {
      // REQUIRED BY APP - localStorage support
      console.error("[AppSettings Service] LocalStorage NOT SUPPORTED by browser\nThis is a requirement to run Kip. See browser documentation to enable this feature.");

    } else {
      this.configStorage = configAccessFor(this.auth.session()).storage;
      this.startup();
    }

    this.storage.writeRefused$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.onWriteRefused());
  }

  private writeRefusalCheck = false;

  /**
   * The server refused a save. Signed out or another identity: KIP restarts (`identityChanged$`).
   * Rights lowered to read-only: later changes stay in memory, and the user is told.
   */
  private async onWriteRefused(): Promise<void> {
    // Queued saves are refused one after the other: one check answers for all of them.
    if (this.configStorage !== 'server' || this.writeRefusalCheck) return;
    this.writeRefusalCheck = true;
    try {
      const session = await this.auth.refreshLoginStatus({ force: true });
      if (configAccessFor(session).storage !== 'server-read-only') return;
      this.configStorage = 'server-read-only';
      this.snackBar.open(READ_ONLY_REFUSED_MESSAGE, 'Close', { duration: 0, verticalPosition: 'top' });
    } finally {
      this.writeRefusalCheck = false;
    }
  }

  /** Read-only access cannot replace the configuration on the server: says so and returns true. */
  private refusesServerSave(): boolean {
    if (this.configStorage !== 'server-read-only') return false;
    this.snackBar.open(READ_ONLY_SAVE_MESSAGE, 'Close', { duration: 0, verticalPosition: 'top' });
    return true;
  }

  private async startup(): Promise<void> {
    if (this.configOnServer) {
      if (!this.storage.isRemoteContextBootstrapped() || this.storage.initConfig === null) {
        console.warn('[AppSettings Service] Shared configuration enabled but remote bootstrap handoff is missing. Waiting for explicit recovery action.');
        return;
      }

      this.configVersion = this.storage.initConfig?.app?.configVersion;
      this.activeConfig = this.storage.initConfig;
      this.pushSettings();
    } else {
      console.log("[AppSettings Service] LocalStorage enabled");
      const localStorageConfig: IConfig = { app: null, theme: null, dashboards: [] };
      localStorageConfig.app = this.loadConfigFromLocalStorage("appConfig");
      this.configVersion = localStorageConfig.app?.configVersion;
      localStorageConfig.dashboards = this.loadConfigFromLocalStorage("dashboardsConfig");
      localStorageConfig.theme = this.loadConfigFromLocalStorage("themeConfig");
      this.activeConfig = localStorageConfig;
      this.pushSettings();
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

  /** Gives the settings to `ConfigService`, and keeps the dashboards and datasets, which it does not hold yet. */
  private pushSettings(): void {
    this.activeConfig.app ??= this.getDefaultAppConfig();
    this.config.load(this.activeConfig.app, this.activeConfig.theme);
    this.dataSets = this.activeConfig.app.dataSets ?? [];
    this._dashboards = this.activeConfig.dashboards ?? [];
  }

  /** A setting as an Observable that gives its value at once, as the BehaviorSubjects it replaces did. */
  private observe<K extends keyof IKipSettings>(key: K): Observable<IKipSettings[K]> {
    const value: Signal<IKipSettings[K]> = computed(() => this.config.settings()[key]);
    const changes = toObservable(value);
    return defer(() => concat(of(value()), changes)).pipe(distinctUntilChanged());
  }

  //UnitDefaults
  public getDefaultUnitsAsO() {
    return this.unitDefaults$;
  }
  public getDefaultUnits() {
    return this.config.settings().unitDefaults;
  }
  public setDefaultUnits(newDefaults: IUnitDefaults) {
    this.config.setSettings({ unitDefaults: newDefaults });
  }

  // Configuration version
  public getConfigVersion(): number | undefined {
    return this.activeConfig.app?.configVersion ?? undefined;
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

  // Themes
  public getThemeNameAsO() {
    return this.themeName$;
  }

  public setThemeName(newTheme: string) {
    this.config.setSettings({ themeName: newTheme });
  }

  public getThemeName(): string {
    return this.config.settings().themeName;
  }

  // Auto night mode
  public getAutoNightModeAsO() {
    return this.autoNightMode$;
  }

  public setAutoNightMode(enabled: boolean) {
    this.config.setSettings({ autoNightMode: enabled });
  }

  public getAutoNightMode(): boolean {
    return this.config.settings().autoNightMode;
  }

  // Red night mode
  public getRedNightModeAsO() {
    return this.redNightMode$;
  }

  public getRedNightMode(): boolean {
    return this.config.settings().redNightMode;
  }

  public setRedNightMode(enabled: boolean) {
    this.config.setSettings({ redNightMode: enabled });
  }

  // isRemoteControl mode
  public getIsRemoteControlAsO() {
    return this.isRemoteControl$;
  }

  public getIsRemoteControl(): boolean {
    return this.config.settings().isRemoteControl;
  }

  public setIsRemoteControl(enabled: boolean) {
    this.config.setSettings({ isRemoteControl: enabled });
  }

  // Remote Control Instance Name
  public getInstanceNameAsO() {
    return this.instanceName$;
  }

  public getInstanceName(): string {
    return this.config.settings().instanceName;
  }

  public setInstanceName(name: string) {
    this.config.setSettings({ instanceName: name });
  }

  public getDisablePathValidation(): boolean {
    return this.config.disablePathValidation();
  }

  public setDisablePathValidation(disable: boolean) {
    this.config.setDisablePathValidation(disable);
  }

  // --- split Shell Settings API ---
  public getSplitShellEnabledAsO() {
    return this.splitShellEnabled$;
  }
  public getSplitShellEnabled(): boolean {
    return this.config.settings().splitShellEnabled;
  }
  public setSplitShellEnabled(enabled: boolean): void {
    this.config.setSettings({ splitShellEnabled: enabled });
  }

  public getSplitShellSideAsO() {
    return this.splitShellSide$;
  }
  public getSplitShellSide(): 'left' | 'right' {
    return this.config.settings().splitShellSide;
  }
  public setSplitShellSide(side: 'left' | 'right'): void {
    this.config.setSettings({ splitShellSide: side });
  }

  public getWidgetTitleSizeAsO() {
    return this.widgetTitleSize$;
  }
  /** The size the user chose for the widget titles; `undefined` when they have not chosen. */
  public getWidgetTitleSize(): WidgetTitleSize | undefined {
    return this.config.settings().widgetTitleSize;
  }
  public setWidgetTitleSize(size: WidgetTitleSize | undefined): void {
    this.config.setSettings({ widgetTitleSize: size });
  }

  public getWidgetHistoryDisabledAsO() {
    return this.widgetHistoryDisabled$;
  }
  public getWidgetHistoryDisabled(): boolean {
    return this.config.settings().widgetHistoryDisabled;
  }
  public setWidgetHistoryDisabled(disabled: boolean): void {
    this.config.setSettings({ widgetHistoryDisabled: disabled });
  }

  public getWakeLockDisabledAsO() {
    return this.wakeLockDisabled$;
  }
  public getWakeLockDisabled(): boolean {
    return this.config.settings().wakeLockDisabled;
  }
  /**
   * Sets where this display reads widget history, and saves it with the display's settings.
   *
   * @param choice `kip` for the KIP plugin's provider, `default` for the server's default provider.
   * @example settings.setHistoryProvider('default');
   */
  public setHistoryProvider(choice: THistoryProviderChoice): void {
    this.config.setSettings({ historyProvider: choice });
  }

  public setWakeLockDisabled(disabled: boolean): void {
    this.config.setSettings({ wakeLockDisabled: disabled });
  }

  public getSplitShellSwipeDisabledAsO() {
    return this.splitShellSwipeDisabled$;
  }
  public getSplitShellSwipeDisabled(): boolean {
    return this.config.settings().splitShellSwipeDisabled;
  }
  public setSplitShellSwipeDisabled(enabled: boolean): void {
    this.config.setSettings({ splitShellSwipeDisabled: enabled });
  }

  public getSplitShellWidthAsO() {
    return this.splitShellWidth$;
  }
  public getSplitShellWidth(): number {
    return this.config.settings().splitShellWidth;
  }
  /** @param width The dashboard's share of the screen, kept between 0.1 and 0.9. */
  public setSplitShellWidth(width: number): void {
    this.config.setSettings({ splitShellWidth: width });
  }

  public getNightModeBrightness(): number {
    return this.config.settings().nightModeBrightness;
  }

  public setNightModeBrightness(brightness: number): void {
    this.config.setSettings({ nightModeBrightness: brightness });
  }

  // Widgets
  public getWidgets() {
    return this.widgets;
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

  // Notification Service Setting
  public getNotificationServiceConfigAsO(): Observable<INotificationConfig> {
    return this.notificationConfig$;
  }
  public getNotificationConfig(): INotificationConfig {
    return this.config.settings().notificationConfig;
  }
  public setNotificationConfig(notificationConfig: INotificationConfig) {
    this.config.setSettings({ notificationConfig });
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
    const read = (key: string): unknown => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? 'null');
      } catch {
        return null;
      }
    };
    const app = read('appConfig') as IAppConfig | null;
    const dashboards = read('dashboardsConfig');
    if (!app || !Array.isArray(dashboards) || dashboards.length === 0) return null;
    return { app, dashboards: dashboards as Dashboard[], theme: read('themeConfig') as IThemeConfig | null };
  }

  /**
   * Saves this browser's configuration as the signed-in user's (or device's) server configuration,
   * then restarts KIP with it. For a first sign-in, when the server has no configuration yet.
   *
   * @example settings.copyBrowserConfigToServer();
   */
  public async copyBrowserConfigToServer(): Promise<void> {
    const config = this.browserConfig();
    if (!config || !this.configOnServer || this.refusesServerSave()) return;
    try {
      await this.storage.setConfig('user', SHARED_CONFIG_NAME, config);
      this.reloadApp();
    } catch (error) {
      console.error("[AppSettings Service] Error copying the browser configuration to the server", error);
      this.snackBar.open('Problem saving configuration to the server. Resolve this issue before KIP can be used reliably.', 'Close', { duration: 0, verticalPosition: 'top' });
    }
  }

  /**
   * Replaces the configuration with the default one and restarts KIP: on the server, the admin's default
   * configuration template when there is one, else KIP's blank configuration; in the browser, the blank one.
   * Refused for read-only access.
   *
   * @example settings.resetSettings();
   */
  public resetSettings() {
    if (this.refusesServerSave()) return;

      if (this.configOnServer) {
        // KIP's blank configuration, without touching the configuration this browser keeps.
        const newDefaultConfig: IConfig = structuredClone(defaultConfig);
        if (this.storage.storageServiceReady$.getValue()) {
          // The admin's default configuration template, when there is one, replaces KIP's blank configuration.
          this.storage.getDefaultConfigTemplate(CONFIG_FILE_VERSION, LATEST_CONFIG_VERSION)
            .then(template => this.storage.setConfig('user', SHARED_CONFIG_NAME, template ?? newDefaultConfig))
            .then(() => {
              console.log("[AppSettings Service] Replaced server config name: " + SHARED_CONFIG_NAME + ", with default configuration values");
              this.reloadApp();
            })
            .catch(error => {
              console.error("[AppSettings Service] Error replacing server config name: " + SHARED_CONFIG_NAME + ", with default configuration values", error);
              this.snackBar.open(
                'Problem saving configuration to the server. Resolve this issue before KIP can be used reliably.',
                'Close',
                {
                  duration: 0,
                  verticalPosition: 'top'
                }
              );
            });
        }
      } else {
        // The blank configuration replaces the one this browser keeps.
        this.config.discardPendingWrites();
        this.getDefaultAppConfig();
        this.getDefaultThemeConfig();
        this.getDefaultDashboardsConfig();
        this.reloadApp();
      }
  }

  /**
   * Updates keys of localStorage config and reloads apps if required to apply new config.
   *
   * IMPORTANT NOTE: Kip does not apply config unless app is reloaded
   *
   * @param configType String of either appConfig, widgetConfig, dashboardConfig or themeConfig.
   * @param newConfig Object containing config. Of type IAppConfig, IWidgetConfig, Dashboard[] or IThemeConfig
   * @param reloadApp Optional Boolean. If True, the app will reload, else does nothing. Defaults to False.
   */
  public replaceConfig(configType: string, newConfig: IAppConfig | IThemeConfig | Dashboard[], reloadApp?: boolean) {
    this.config.discardPendingWrites(); // they belong to the configuration this one replaces
    const jsonConfig = JSON.stringify(newConfig);
    localStorage.setItem(configType, jsonConfig);
    if (reloadApp) {
      this.reloadApp();
    }
  }

  public loadDemoConfig() {
    if (this.configOnServer) {
      if (this.refusesServerSave()) return;
      const demoConfig: IConfig = {
        app: DemoAppConfig,
        dashboards: DemoDashboardsConfig,
        theme: DemoThemeConfig
      };
      console.log("[AppSettings Service] Loading Demo configuration settings as remote config: " + this.configOnServer + " and reloading app.");
      // Wait for the server write to land before reloading; reloading mid-request
      // aborts the POST and leaves the previous configuration in place.
      if (this.storage.storageServiceReady$.getValue()) {
        this.storage.setConfig('user', SHARED_CONFIG_NAME, demoConfig)
          .then(() => {
            this.reloadApp();
          })
          .catch(error => {
            console.error("[AppSettings Service] Error saving demo configuration to the server", error);
            this.snackBar.open(
              'Problem saving configuration to the server. Resolve this issue before KIP can be used reliably.',
              'Close',
              {
                duration: 0,
                verticalPosition: 'top'
              }
            );
          });
      }
    } else {
      console.log("[AppSettings Service] Loading Demo configuration settings to LocalStorage");
      this.replaceConfig("appConfig", DemoAppConfig);
      this.replaceConfig("dashboardsConfig", DemoDashboardsConfig);
      this.replaceConfig("themeConfig", DemoThemeConfig, true);
    }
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
    const settings: Partial<IKipSettings> = { ...this.config.settings() };
    delete settings.themeName; // saved in the theme part
    return { ...settings, configVersion: this.configVersion ?? LATEST_CONFIG_VERSION, dataSets: this.dataSets } as IAppConfig;
  }

  private buildDashboardStorageObject() {
    return this._dashboards;
  }

  private buildThemeStorageObject(): IThemeConfig {
    return { themeName: this.config.settings().themeName };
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

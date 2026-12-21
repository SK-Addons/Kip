import { Injectable, inject, signal } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

import { IDatasetServiceDatasetConfig } from './dataset-stream.service';
import { IWidget } from '../interfaces/widgets-interface';
import { IUnitDefaults } from './units.service';
import { UUID } from '../utils/uuid.util';

import { IConfig, IAppConfig, IConnectionConfig, IThemeConfig, INotificationConfig, WIDGET_TITLE_SIZES, WidgetTitleSize, THistoryProviderChoice } from "../interfaces/app-settings.interfaces";
import { DefaultAppConfig, DefaultConnectionConfig as DefaultConnectionConfig, DefaultThemeConfig, defaultConfig } from '../../../default-config/config.blank.const';
import { DefaultUnitsConfig } from '../../../default-config/config.blank.units.const'
import { DefaultNotificationConfig } from '../../../default-config/config.blank.notification.const';
import { DemoAppConfig, DemoThemeConfig, DemoDashboardsConfig } from '../../../default-config/config.demo.const';
import { MatSnackBar } from '@angular/material/snack-bar';

import { StorageService } from './storage.service';
import { Dashboard } from './dashboard.service';
import { SignalKConnectionService } from '../services/signalk-connection.service';
import { AuthenticationService } from '../session/authentication.service';
import { compare } from 'compare-versions';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { configStorageFor, TConfigStorage } from '../session/config-storage.util';


const defaultTheme = '';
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
const READ_ONLY_REFUSED_MESSAGE = 'The server no longer lets you save the configuration. Your changes last until KIP reloads.';
const READ_ONLY_SAVE_MESSAGE = 'Read-only access cannot save a configuration on the server.';
/** Name of the configuration KIP uses on the server, in the user's (or device's) applicationData. */
export const SHARED_CONFIG_NAME = 'default';
const latestConnectionConfigVersion = 13; // connectionConfig has its own version: it stays in the browser and is not part of a saved configuration.
@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private readonly storage = inject(StorageService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly server = inject(SignalKConnectionService);
  private readonly auth = inject(AuthenticationService);

  private unitDefaults: BehaviorSubject<IUnitDefaults> = new BehaviorSubject<IUnitDefaults>({});
  private themeName: BehaviorSubject<string> = new BehaviorSubject<string>(defaultTheme);
  private kipKNotificationConfig: BehaviorSubject<INotificationConfig> = new BehaviorSubject<INotificationConfig>(DefaultNotificationConfig);
  private autoNightMode: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private redNightMode: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private nightModeBrightness: BehaviorSubject<number> = new BehaviorSubject<number>(1);
  private isRemoteControl: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private instanceName: BehaviorSubject<string> = new BehaviorSubject<string>('');
  private splitShellEnabled: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private splitShellSide: BehaviorSubject<'left' | 'right'> = new BehaviorSubject<'left' | 'right'>('left');
  private splitShellSwipeDisabled: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private splitShellWidth: BehaviorSubject<number> = new BehaviorSubject<number>(0.5);
  private widgetHistoryDisabled: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private wakeLockDisabled: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  private readonly _historyProvider = signal<THistoryProviderChoice>('kip');
  /** Where this display reads widget history: the KIP provider, or the server's default. */
  public readonly historyProvider = this._historyProvider.asReadonly();
  private widgetTitleSize: BehaviorSubject<WidgetTitleSize | undefined> = new BehaviorSubject<WidgetTitleSize | undefined>(undefined);

  /** The WebSocket leaves out remote sources (AIS, DSC targets). */
  public unsubscribeRemoteSources = false;
  /** A user signs in on this device. */
  private signInExpected = true;
  /** Where the configuration is read and saved (`session-scenarios.md`, section 3). */
  public configStorage: TConfigStorage = 'browser';
  /** The configuration is read from the server: a user or a device was signed in when KIP started. */
  public get configOnServer(): boolean { return this.configStorage !== 'browser'; }
  private activeConfig: IConfig = { app: null, theme: null, dashboards: [] };

  private kipUUID = '';
  private widgets: IWidget[] = [];
  private _dashboards: Dashboard[] = [];
  private dataSets: IDatasetServiceDatasetConfig[] = [];
  public configUpgrade = signal<boolean>(false);
  /** True from startup to the reload that ends an automatic upgrade: the running app holds the old configuration and must not save it over the new one. */
  private get savesPaused(): boolean { return isAutoUpgradable(this.configVersion); }
  private configVersion: number | undefined; // store actual config version from config version property in config
  private disablePathValidation = false; // used to disable path validation in path control component in widget options.

  constructor() {
    console.log("[AppSettings Service] Service startup...");
    this.storage.activeConfigFileVersion = CONFIG_FILE_VERSION;

    if (!window.localStorage) {
      // REQUIRED BY APP - localStorage support
      console.error("[AppSettings Service] LocalStorage NOT SUPPORTED by browser\nThis is a requirement to run Kip. See browser documentation to enable this feature.");

    } else {
      this.loadConnectionConfig();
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
      if (configStorageFor(session) !== 'server-read-only') return;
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
      this.checkConfigUpgradeRequired(false, this.storage.initConfig?.app?.configVersion);
      this.activeConfig = this.storage.initConfig;
      this.pushSettings();
    } else {
      console.log("[AppSettings Service] LocalStorage enabled");
      const localStorageConfig: IConfig = { app: null, theme: null, dashboards: [] };
      localStorageConfig.app = this.loadConfigFromLocalStorage("appConfig");
      this.configVersion = localStorageConfig.app?.configVersion;
      this.checkConfigUpgradeRequired(true, localStorageConfig.app?.configVersion);
      localStorageConfig.dashboards = this.loadConfigFromLocalStorage("dashboardsConfig");
      localStorageConfig.theme = this.loadConfigFromLocalStorage("themeConfig");
      this.activeConfig = localStorageConfig;
      this.pushSettings();
    }
  }

  private loadConnectionConfig(): void {
    const config: IConnectionConfig = this.loadConfigFromLocalStorage("connectionConfig");

    this.unsubscribeRemoteSources = config.unsubscribeRemoteSources ?? false;
    this.signInExpected = config.signInExpected ?? true;
    this.configStorage = configStorageFor(this.auth.session());
    this.kipUUID = config.kipUUID;
  }

  public resetConnection() {
    localStorage.setItem("connectionConfig", JSON.stringify(this.getDefaultConnectionConfig()));
    this.reloadApp();
  }

  private checkConfigUpgradeRequired(isLocalStorageConfig: boolean, storageVersion?: number): void {
    if (storageVersion !== LATEST_CONFIG_VERSION) {
      this.configUpgrade.set(true);
    }
  }

  /**
   * Get configuration from local browser storage rather then in
   * memory running config.
   *
   * @param {string} type Possible choices are: appConfig, dashboardsConfig, themeConfig, connectionConfig or older v2 if they are present widgetConfig, layoutConfig, themeConfig, zonesConfig, connectionConfig.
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

        case "connectionConfig":
          config = this.getDefaultConnectionConfig();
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

    if(type === 'connectionConfig') {
      if (config.configVersion !== latestConnectionConfigVersion) {
        console.log(`[AppSettings Service] Invalid ${type} version. Force loading defaults`);

        switch (type) {
          case "connectionConfig":
            config = this.getDefaultConnectionConfig();
            break;
        }
      }
    }

    return config;
  }

  private pushSettings(): void {
    const appConfig = this.activeConfig.app ?? this.getDefaultAppConfig();
    this.activeConfig.app = appConfig;

    if (this.activeConfig.theme) {
      this.themeName.next(this.activeConfig.theme.themeName);
    }
    this.dataSets = appConfig.dataSets;
    this.unitDefaults.next(appConfig.unitDefaults);
    this.kipKNotificationConfig.next(appConfig.notificationConfig);
    // Read before the settings below: a missing one is saved at once, with all the others as they are then.
    // Not saved itself when missing: the user has not chosen yet. An unknown value counts as no choice.
    this.widgetTitleSize.next(WIDGET_TITLE_SIZES.find(size => size === appConfig.widgetTitleSize));

    if (appConfig.autoNightMode === undefined) {
      this.setAutoNightMode(false);
    } else {
      this.autoNightMode.next(appConfig.autoNightMode);
    }

    if (appConfig.redNightMode === undefined) {
      this.setRedNightMode(false);
    } else {
      this.redNightMode.next(appConfig.redNightMode);
    }

    if (appConfig.nightModeBrightness === undefined) {
      this.setNightModeBrightness(0.2);
    } else {
      this.nightModeBrightness.next(appConfig.nightModeBrightness);
    }

    if (this.activeConfig.dashboards === undefined) {
      this._dashboards = [];
    } else {
      this._dashboards = this.activeConfig.dashboards;
    }

    if (appConfig.isRemoteControl === undefined) {
      this.setIsRemoteControl(false);
    } else {
      this.isRemoteControl.next(appConfig.isRemoteControl);
    }

    if (appConfig.instanceName === undefined) {
      this.setInstanceName('');
    } else {
      this.instanceName.next(appConfig.instanceName);
    }

    if (appConfig.splitShellEnabled === undefined) {
      this.setSplitShellEnabled(false);
    } else {
      this.splitShellEnabled.next(appConfig.splitShellEnabled);
    }

    if (appConfig.splitShellSide === undefined) {
      this.setSplitShellSide('left');
    } else {
      this.splitShellSide.next(appConfig.splitShellSide);
    }

    if (appConfig.splitShellSwipeDisabled === undefined) {
      this.setSplitShellSwipeDisabled(false);
    } else {
      this.splitShellSwipeDisabled.next(appConfig.splitShellSwipeDisabled);
    }

    if (appConfig.splitShellWidth === undefined) {
      this.setSplitShellWidth(0.5); // default ratio
    } else {
      this.splitShellWidth.next(appConfig.splitShellWidth);
    }

    const serverVersion = this.server.serverVersion$.getValue();
    const historyApiSupported = typeof serverVersion === 'string' && serverVersion.trim().length > 0
      ? compare(serverVersion, '2.22.1', ">=")
      : false;
    if (appConfig.widgetHistoryDisabled === undefined) {
      this.setWidgetHistoryDisabled(historyApiSupported ? false : true);
    } else {
      this.widgetHistoryDisabled.next(historyApiSupported ? appConfig.widgetHistoryDisabled : true);
    }

    this.wakeLockDisabled.next(appConfig.wakeLockDisabled ?? false);
    this._historyProvider.set(appConfig.historyProvider === 'default' ? 'default' : 'kip');
  }

  //UnitDefaults
  public getDefaultUnitsAsO() {
    return this.unitDefaults.asObservable();
  }
  public getDefaultUnits() {
    return this.unitDefaults.getValue();
  }
  public setDefaultUnits(newDefaults: IUnitDefaults) {
    this.unitDefaults.next(newDefaults);
    if (this.configOnServer) {
      this.patchSharedConfig('Array<IUnitDefaults>', newDefaults);

    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  // Configuration version
  public getConfigVersion(): number | undefined {
    return this.activeConfig.app?.configVersion ?? undefined;
  }

  // App config - use by Settings Config Component
  public getAppConfig(): IAppConfig {
    return this.buildAppStorageObject();
  }

  public getConnectionConfig(): IConnectionConfig {
    return this.buildConnectionStorageObject();
  }

  /**
   * Whether the WebSocket leaves out remote sources (AIS, DSC targets). Applies at the next start.
   *
   * @param unsubscribe True to receive only this vessel's data.
   * @example settings.setUnsubscribeRemoteSources(true); settings.reloadApp();
   */
  public setUnsubscribeRemoteSources(unsubscribe: boolean): void {
    this.unsubscribeRemoteSources = unsubscribe;
    this.saveConnectionConfigToLocalStorage();
  }

  /**
   * Whether a user signs in on this device. False when the user continues without signing in or
   * signs out: KIP then starts without the sign-in page.
   *
   * @param expected True to open the sign-in page at startup when nobody is signed in.
   * @example settings.setSignInExpected(false);
   */
  public setSignInExpected(expected: boolean): void {
    this.signInExpected = expected;
    this.saveConnectionConfigToLocalStorage();
  }

  public getDashboardConfig(): Dashboard[] {
    return this.buildDashboardStorageObject();
  }

  public getThemeConfig(): IThemeConfig {
    return this.buildThemeStorageObject();
  }

  public get KipUUID(): string {
    return this.kipUUID;
  }

  // Themes
  public getThemeNameAsO() {
    return this.themeName.asObservable();
  }

  public setThemeName(newTheme: string) {
    this.themeName.next(newTheme);
    if (this.configOnServer) {
      const theme: IThemeConfig = {
        themeName: newTheme
      }
      this.patchSharedConfig('IThemeConfig', theme)
    } else {
      this.saveThemeConfigToLocalStorage();
    }
  }

  public getThemeName(): string {
    return this.themeName.getValue();;
  }

  // Auto night mode
  public getAutoNightModeAsO() {
    return this.autoNightMode.asObservable();
  }

  public setAutoNightMode(enabled: boolean) {
    this.autoNightMode.next(enabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getAutoNightMode(): boolean {
    return this.autoNightMode.getValue();
  }

  // Red night mode
  public getRedNightModeAsO() {
    return this.redNightMode.asObservable();
  }

  public getRedNightMode(): boolean {
    return this.redNightMode.getValue();
  }

  public setRedNightMode(enabled: boolean) {
    this.redNightMode.next(enabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  // isRemoteControl mode
  public getIsRemoteControlAsO() {
    return this.isRemoteControl.asObservable();
  }

  public getIsRemoteControl(): boolean {
    return this.isRemoteControl.getValue();
  }

  public setIsRemoteControl(enabled: boolean) {
    this.isRemoteControl.next(enabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  // Remote Control Instance Name
  public getInstanceNameAsO() {
    return this.instanceName.asObservable();
  }

  public getInstanceName(): string {
    return this.instanceName.getValue();
  }

  public setInstanceName(name: string) {
    this.instanceName.next(name);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getDisablePathValidation(): boolean {
    return this.disablePathValidation;
  }

  public setDisablePathValidation(disable: boolean) {
    this.disablePathValidation = disable;
  }

  // --- split Shell Settings API ---
  public getSplitShellEnabledAsO() {
    return this.splitShellEnabled.asObservable();
  }
  public getSplitShellEnabled(): boolean {
    return this.splitShellEnabled.getValue();
  }
  public setSplitShellEnabled(enabled: boolean): void {
    this.splitShellEnabled.next(enabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getSplitShellSideAsO() {
    return this.splitShellSide.asObservable();
  }
  public getSplitShellSide(): 'left' | 'right' {
    return this.splitShellSide.getValue();
  }
  public setSplitShellSide(side: 'left' | 'right'): void {
    this.splitShellSide.next(side);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getWidgetTitleSizeAsO() {
    return this.widgetTitleSize.asObservable();
  }
  /** The size the user chose for the widget titles; `undefined` when they have not chosen. */
  public getWidgetTitleSize(): WidgetTitleSize | undefined {
    return this.widgetTitleSize.getValue();
  }
  public setWidgetTitleSize(size: WidgetTitleSize | undefined): void {
    if (size === this.getWidgetTitleSize()) return; // nothing to save
    this.widgetTitleSize.next(size);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

    public getWidgetHistoryDisabledAsO() {
    return this.widgetHistoryDisabled.asObservable();
  }
  public getWidgetHistoryDisabled(): boolean {
    return this.widgetHistoryDisabled.getValue();
  }
  public setWidgetHistoryDisabled(disabled: boolean): void {
    this.widgetHistoryDisabled.next(disabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getWakeLockDisabledAsO() {
    return this.wakeLockDisabled.asObservable();
  }
  public getWakeLockDisabled(): boolean {
    return this.wakeLockDisabled.getValue();
  }
  /**
   * Sets where this display reads widget history, and saves it with the display's settings.
   *
   * @param choice `kip` for the KIP plugin's provider, `default` for the server's default provider.
   * @example settings.setHistoryProvider('default');
   */
  public setHistoryProvider(choice: THistoryProviderChoice): void {
    if (choice === this._historyProvider()) return; // nothing to save
    this._historyProvider.set(choice);
    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', this.buildAppStorageObject());
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public setWakeLockDisabled(disabled: boolean): void {
    if (disabled === this.getWakeLockDisabled()) return; // nothing to save
    this.wakeLockDisabled.next(disabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getSplitShellSwipeDisabledAsO() {
    return this.splitShellSwipeDisabled.asObservable();
  }
  public getSplitShellSwipeDisabled(): boolean {
    return this.splitShellSwipeDisabled.getValue();
  }
  public setSplitShellSwipeDisabled(enabled: boolean): void {
    this.splitShellSwipeDisabled.next(enabled);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getSplitShellWidthAsO() {
    return this.splitShellWidth.asObservable();
  }
  public getSplitShellWidth(): number {
    return this.splitShellWidth.getValue();
  }
  public setSplitShellWidth(width: number): void {
    // interpret input as ratio (0-1), clamp to sensible bounds
    const ratio = Math.min(0.9, Math.max(0.1, width));
    this.splitShellWidth.next(ratio);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
  }

  public getNightModeBrightness(): number {
    return this.nightModeBrightness.getValue();
  }

  public setNightModeBrightness(brightness: number): void {
    this.nightModeBrightness.next(brightness);
    const appConf = this.buildAppStorageObject();

    if (this.configOnServer) {
      this.patchSharedConfig('IAppConfig', appConf);
    } else {
      this.saveAppConfigToLocalStorage();
    }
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
    return this.kipKNotificationConfig.asObservable();
  }
  public getNotificationConfig(): INotificationConfig {
    return this.kipKNotificationConfig.getValue();
  }
  public setNotificationConfig(notificationConfig: INotificationConfig) {
    this.kipKNotificationConfig.next(notificationConfig);
    if (this.configOnServer) {
      this.patchSharedConfig('INotificationConfig', notificationConfig);
    } else {
      this.saveAppConfigToLocalStorage();
    }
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
   * @param configType String of either connectionConfig, appConfig, widgetConfig, dashboardConfig or themeConfig.
   * @param newConfig Object containing config. Of type IAppConfig, IWidgetConfig, Dashboard[] or IThemeConfig
   * @param reloadApp Optional Boolean. If True, the app will reload, else does nothing. Defaults to False.
   */
  public replaceConfig(configType: string, newConfig: IAppConfig | IConnectionConfig | IThemeConfig | Dashboard[], reloadApp?: boolean) {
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
  private buildAppStorageObject() {

    const storageObject: IAppConfig = {
      configVersion: this.configVersion ?? LATEST_CONFIG_VERSION,
      autoNightMode: this.autoNightMode.getValue(),
      redNightMode: this.redNightMode.getValue(),
      nightModeBrightness: this.nightModeBrightness.getValue(),
      isRemoteControl: this.isRemoteControl.getValue(),
      instanceName: this.instanceName.getValue(),
      dataSets: this.dataSets,
      unitDefaults: this.unitDefaults.getValue(),
      notificationConfig: this.kipKNotificationConfig.getValue(),
      splitShellEnabled: this.splitShellEnabled.getValue(),
      splitShellSide: this.splitShellSide.getValue() ?? 'right',
      splitShellWidth: this.splitShellWidth.getValue() ?? 0.5,
      splitShellSwipeDisabled: this.splitShellSwipeDisabled.getValue(),
      widgetHistoryDisabled: this.widgetHistoryDisabled.getValue(),
      wakeLockDisabled: this.wakeLockDisabled.getValue(),
      historyProvider: this._historyProvider(),
      widgetTitleSize: this.widgetTitleSize.getValue()
    }
    return storageObject;
  }

  private buildConnectionStorageObject() {
    const storageObject: IConnectionConfig = {
      configVersion: latestConnectionConfigVersion,
      kipUUID: this.kipUUID,
      unsubscribeRemoteSources: this.unsubscribeRemoteSources,
      signInExpected: this.signInExpected
    }
    return storageObject;
  }

  private buildDashboardStorageObject() {
    return this._dashboards;
  }

  private buildThemeStorageObject() {
    const storageObject: IThemeConfig = {
      themeName: this.themeName.getValue()
      }
    return storageObject;
  }

  private patchSharedConfig(objType: string, value: unknown): void {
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

  private saveConnectionConfigToLocalStorage() {
    console.log("[AppSettings Service] Saving Connection config to LocalStorage");
    localStorage.setItem('connectionConfig', JSON.stringify(this.buildConnectionStorageObject()));
  }

  private saveLDashboardsConfigToLocalStorage(dashboards: Dashboard[]) {
    if (this.savesPaused) return;
    console.log("[AppSettings Service] Saving Dashboard config to LocalStorage");
    localStorage.setItem('dashboardsConfig', JSON.stringify(dashboards));
  }

  private  saveThemeConfigToLocalStorage() {
    if (this.savesPaused) return;
    console.log("[AppSettings Service] Saving Theme config to LocalStorage");
    localStorage.setItem('themeConfig', JSON.stringify(this.buildThemeStorageObject()));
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

  private getDefaultConnectionConfig(): IConnectionConfig {
    const config: IConnectionConfig = DefaultConnectionConfig;
    config.kipUUID = UUID.create();
    localStorage.setItem('connectionConfig', JSON.stringify(config));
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

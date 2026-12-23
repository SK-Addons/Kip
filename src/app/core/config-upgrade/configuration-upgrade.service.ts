import { inject, signal, Service } from '@angular/core';
import { StorageService } from '../services/storage.service';
import { ConfigService } from '../config/config.service';
import { CONFIG_FILE_VERSION, isAutoUpgradable, LATEST_CONFIG_VERSION, PREVIOUS_CONFIG_FILE_VERSION, SHARED_CONFIG_NAME } from '../config/config-file';
import { readStoredJson } from '../config/config-targets';
import { IAppConfig, IConfig } from '../interfaces/app-settings.interfaces';
import { GridStackWidget } from 'gridstack';
import { NgGridStackWidget } from 'gridstack/dist/angular';
import { Dashboard } from '../services/dashboard.service';
import { normalizeDeviceSelections } from '../utils/tracked-devices.util';

/** Saved widget as written by KIP 4.x and older. */
interface ILegacyGridWidget extends GridStackWidget {
  selector?: string;
  input?: { widgetProperties?: { type?: string; uuid?: string; config?: unknown } };
}

interface DataChartConfigUpdate {
  datachartPath: string;
  datachartSource: string;
  period: number;
  timeScale: string;
  datasetUUID: string;
}

/** localStorage key that keeps the version 12 configuration as it was before its upgrade: local storage has no files. */
export const LOCAL_V12_BACKUP_KEY = 'configBackupV12';

/**
 * Upgrades saved configurations to the current version, one step after the other:
 * - 11 (KIP 3) -> 12: 24-column grid, Host2 widgets
 * - 12 (KIP 4) -> 13: gridstack's widget format, `selector`/`input` become `component`/`props`
 *
 * Shared configurations go from the previous file to the current one, which leaves the originals for the older
 * KIP. The rest of the app only knows the current version.
 */
@Service({ autoProvided: false })
export class ConfigurationUpgradeService {
  private _storage = inject(StorageService);
  private readonly _config = inject(ConfigService);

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


    if (isAutoUpgradable(version) && this._config.access().storage !== 'browser') {
      await this.upgradeSharedConfigs();

    } else if (version === 12) {
      this.upgradeLocalV12Config();

    } else if (version === 11) {
      // LocalStorage upgrade path for config version 11
      // As read: the datasets of version 11 are still in it, and become Data Chart widgets.
      const loaded = this._config.document();
      if (!loaded?.app) {
        this.pushError('[Upgrade] No configuration to upgrade. Reload KIP to try again.');
        this.upgrading.set(false);
        return;
      }
      const upgradedConfig = structuredClone({ app: loaded.app, dashboards: loaded.dashboards ?? [], theme: loaded.theme ?? null });

      this.addSplitShellConfigKeys(upgradedConfig.app);
      const datasetInfo = this.extractAppDatasets(upgradedConfig.app);
      this.upgradeDashboardWidgets(upgradedConfig.dashboards);
      this.migrateDatasetsToDataCharts(datasetInfo, upgradedConfig.dashboards);
      this.migrateUseNeedleToEnableNeedle(upgradedConfig.dashboards);
      this.convertV12ToV13(upgradedConfig);

      localStorage.setItem('appConfig', JSON.stringify(upgradedConfig.app));
      localStorage.setItem('dashboardsConfig', JSON.stringify(upgradedConfig.dashboards));
      localStorage.setItem('themeConfig', JSON.stringify(upgradedConfig.theme));
      void this.applyUpgrade();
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
      const items = firstStart
        ? (await this._storage.listConfigs(PREVIOUS_CONFIG_FILE_VERSION)).filter(item => !currentKeys.has(`${item.scope}/${item.name}`))
        : current;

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
          const upgradedConfig = version === 11 ? this.upgradeV11Config(config) : config;
          await this._storage.setConfig(item.scope, item.name, this.convertV12ToV13(upgradedConfig), CONFIG_FILE_VERSION);
          if (key === activeKey) {
            activeUpgraded = true;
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

  private upgradeLocalV12Config(): void {
    const config: IConfig = {
      app: this.fromBrowser('appConfig'),
      dashboards: this.fromBrowser('dashboardsConfig'),
      theme: this.fromBrowser('themeConfig')
    };
    try {
      // Keep the first copy: a second run converts a retry or an imported file, not the configuration KIP 4 left.
      if (localStorage.getItem(LOCAL_V12_BACKUP_KEY) === null) {
        localStorage.setItem(LOCAL_V12_BACKUP_KEY, JSON.stringify(config));
      }
      const upgraded = this.convertV12ToV13(config);
      // The version goes last: if a write fails, the next start upgrades again.
      localStorage.setItem('dashboardsConfig', JSON.stringify(upgraded.dashboards));
      localStorage.setItem('appConfig', JSON.stringify(upgraded.app));
    } catch (error) {
      this.pushError('[Upgrade] Error saving the upgraded configuration: ' + (error as Error).message);
      return;
    }
    void this.applyUpgrade();
  }

  /** Converts a version 12 configuration in place. Widgets already in the current format are kept as is. */
  private convertV12ToV13(config: IConfig): IConfig {
    if (Array.isArray(config.dashboards)) {
      config.dashboards.forEach(dashboard => {
        if (Array.isArray(dashboard?.configuration)) {
          dashboard.configuration = this.convertWidgetsToV13(dashboard.configuration);
        }
      });
    }
    if (config.app) {
      config.app.configVersion = LATEST_CONFIG_VERSION;
    }
    return config;
  }

  private convertWidgetsToV13(widgets: ILegacyGridWidget[]): NgGridStackWidget[] {
    return widgets.map(widget => {
      if (!widget || typeof widget !== 'object') return widget;
      const { selector, input, ...converted } = widget as ILegacyGridWidget & NgGridStackWidget;
      if (selector !== undefined) converted.component ??= selector;
      if (input !== undefined) converted.props ??= input;
      // KIP 4.8 saved a device selection per device and source, and charger and alternator groups by
      // `<id>||<source>`: a device is now one id, read from the widget's one source.
      normalizeDeviceSelections((converted.props as { widgetProperties?: { config?: unknown } } | undefined)?.widgetProperties?.config);
      const children = converted.subGridOpts?.children;
      if (Array.isArray(children)) {
        converted.subGridOpts = { ...converted.subGridOpts, children: this.convertWidgetsToV13(children) };
      }
      return converted;
    });
  }

  private extractAppDatasets(transformedApp: IAppConfig): DataChartConfigUpdate[] {
    if (!transformedApp || !Array.isArray(transformedApp.dataSets)) return [];
    let updatedDatasetCount = 0;

    // Find indices of datasets to extract and remove
    const indicesToRemove: number[] = [];
    const updates: DataChartConfigUpdate[] = [];

    transformedApp.dataSets.forEach((ds, idx) => {
      if (ds.editable === true || ds.editable === undefined) {
        updates.push({
          period: ds.period,
          datachartPath: ds.path,
          datachartSource: ds.pathSource,
          timeScale: ds.timeScaleFormat,
          datasetUUID: ds.uuid
        });
        indicesToRemove.push(idx);
        updatedDatasetCount++;
      }
    });

    // Remove in reverse order to avoid index shifting
    for (let i = indicesToRemove.length - 1; i >= 0; i--) {
      transformedApp.dataSets.splice(indicesToRemove[i], 1);
    }

    if (updatedDatasetCount) {
      this.pushMsg(`[Upgrade] Retired ${updatedDatasetCount} Dataset(s).`);
    }

    return updates;
  }

  private migrateDatasetsToDataCharts(datasetInfo: DataChartConfigUpdate[], dashboards: Dashboard[]): void {
    if (!Array.isArray(datasetInfo) || datasetInfo.length === 0) return;
    if (!Array.isArray(dashboards)) return;

    dashboards.forEach(dashboard => {
      let updatedDatachartCount = 0;
      if (dashboard && Array.isArray(dashboard.configuration)) {
        dashboard.configuration.forEach((widget: ILegacyGridWidget) => {
          const widgetProperties = widget?.input?.widgetProperties;
          const widgetConfig = widgetProperties?.config as Record<string, unknown> | undefined;
          if (widget && typeof widget === 'object' && widgetConfig) {
            const dataset = datasetInfo.find(ds => ds.datasetUUID === widgetConfig.datasetUUID);
            if (dataset) {
              // Add or replace all dataset properties except 'datasetUUID'
              Object.entries(dataset).forEach(([key, value]) => {
                if (key !== 'datasetUUID') {
                  widgetConfig[key] = value;
                }
              });
              delete widgetConfig.datasetUUID;
              delete widgetConfig.timeScaleFormat;
              updatedDatachartCount++;
            }
          }
        });
        if (updatedDatachartCount) {
          this.pushMsg(`[Upgrade] Migrated ${updatedDatachartCount} Realtime Data Chart widget(s).`);
        }
      }
    });
  }

  private upgradeV11Config(config: IConfig): IConfig {
    const app = config.app as IAppConfig;
    this.addSplitShellConfigKeys(app);
    const datasetInfo = this.extractAppDatasets(app);
    this.migrateDatasetsToDataCharts(datasetInfo, config.dashboards);
    this.migrateUseNeedleToEnableNeedle(config.dashboards);
    // Iterate dashboards and force widget selector to 'widget-host2'
    let updatedWidgetCount = 0;
    let dimensionUpdatedCount = 0;
    if (Array.isArray(config.dashboards)) {
      for (const dash of config.dashboards) {
        if (dash && Array.isArray(dash.configuration)) {
          for (const widget of dash.configuration as ILegacyGridWidget[]) {
            if (widget && typeof widget === 'object') {
              if (widget.selector !== 'widget-host2') {
                widget.selector = 'widget-host2';
                updatedWidgetCount++;
              }
              // Helper to safely double a numeric property if > 0 (handles undefined and numeric strings)
              const maybeDouble = (prop: string) => {
                const mutableWidget = widget as unknown as Record<string, unknown>;
                const raw = mutableWidget[prop];
                const numVal = typeof raw === 'string' ? Number(raw) : (raw as number);
                if (Number.isFinite(numVal) && numVal !== 0) {
                  mutableWidget[prop] = numVal * 2;
                  dimensionUpdatedCount++;
                }
              };
              maybeDouble('w');
              maybeDouble('h');
              maybeDouble('x');
              maybeDouble('y');

              // If width/height were missing, add them using minW/minH (or 2)
              const mutableWidget = widget as unknown as Record<string, unknown>;
              if (mutableWidget['w'] === undefined || mutableWidget['w'] === null) {
                const minW = mutableWidget['minW'];
                const baseW = minW ? minW : 2;
                mutableWidget['w'] = baseW;
                dimensionUpdatedCount++;
              }
              if (mutableWidget['h'] === undefined || mutableWidget['h'] === null) {
                const minH = mutableWidget['minH'];
                const baseH = minH ? minH : 2;
                mutableWidget['h'] = baseH;
                dimensionUpdatedCount++;
              }
            }
          }
        }
      }
    }
    if (updatedWidgetCount) {
      this.pushMsg(`[Upgrade] Updated ${updatedWidgetCount} widget selector(s) to 'widget-host2'.`);
    }
    if (dimensionUpdatedCount) {
      this.pushMsg(`[Upgrade] Doubled widget grid metrics for ${dimensionUpdatedCount} non-zero (w/h/x/y) entries.`);
    }

    return {
      app: config.app, theme: config.theme, dashboards: config.dashboards
    };
  }

  private migrateUseNeedleToEnableNeedle(dashboards: Dashboard[]): void {
    if (!Array.isArray(dashboards)) return;
    interface GaugeCfg { enableNeedle?: boolean; useNeedle?: boolean;[k: string]: unknown }
    let updatedCount = 0;
    for (const dash of dashboards) {
      if (!dash || !Array.isArray(dash.configuration)) continue;
      for (const widget of dash.configuration as ILegacyGridWidget[]) {
        const config = widget.input?.widgetProperties?.config as { gauge?: GaugeCfg } | undefined;
        const gauge = config?.gauge;
        if (!gauge || typeof gauge !== 'object') continue;
        if (Object.prototype.hasOwnProperty.call(gauge, 'useNeedle')) {
          if (gauge.enableNeedle === undefined) {
            gauge.enableNeedle = Boolean(gauge.useNeedle);
          } else {
            gauge.enableNeedle = Boolean(gauge.enableNeedle);
          }
          delete gauge.useNeedle;
          updatedCount++;
        }
      }
    }
    if (updatedCount) this.pushMsg(`[Upgrade] Renamed gauge.useNeedle -> gauge.enableNeedle on ${updatedCount} widget(s).`);
  }

  private addSplitShellConfigKeys(app: IAppConfig): void {
    if (!app) return;
    if (app.splitShellEnabled === undefined) app.splitShellEnabled = false;
    if (app.splitShellSide === undefined) app.splitShellSide = "left";
    if (app.splitShellWidth === undefined) app.splitShellWidth = 0.2;
    if (app.splitShellSwipeDisabled === undefined) app.splitShellSwipeDisabled = false;
  }

  private upgradeDashboardWidgets(dashboards: Dashboard[]): void {
    // Iterate dashboards:
    // 1. Force widget selector to 'widget-host2'
    // 2. Double grid metrics (x,y,w,h) if non-zero (leave zeros untouched)
    let selectorUpdatedCount = 0;
    let dimensionUpdatedCount = 0;
    if (Array.isArray(dashboards)) {
      for (const dash of dashboards) {
        if (!dash || !Array.isArray(dash.configuration)) continue;
        for (const widget of dash.configuration as ILegacyGridWidget[]) {
          if (!widget || typeof widget !== 'object') continue;

          // Ensure selector
          if (widget.selector !== 'widget-host2') {
            widget.selector = 'widget-host2';
            selectorUpdatedCount++;
          }

          // Helper to safely double a numeric property if > 0 (handles undefined and numeric strings)
          const maybeDouble = (prop: string) => {
            const mutableWidget = widget as unknown as Record<string, unknown>;
            const raw = mutableWidget[prop];
            const numVal = typeof raw === 'string' ? Number(raw) : (raw as number);
            if (Number.isFinite(numVal) && numVal !== 0) {
              mutableWidget[prop] = numVal * 2;
              dimensionUpdatedCount++;
            }
          };
          maybeDouble('w');
          maybeDouble('h');
          maybeDouble('x');
          maybeDouble('y');

          // If width/height were missing, add them using minW/minH (or 2) and scale to new grid (x2)
          const mutableWidget = widget as unknown as Record<string, unknown>;
          if (mutableWidget['w'] === undefined || mutableWidget['w'] === null) {
            const minWRaw = mutableWidget['minW'] as unknown;
            const minW = typeof minWRaw === 'string' ? Number(minWRaw) : (minWRaw as number);
            const baseW = Number.isFinite(minW) && minW! > 0 ? (minW as number) : 2;
            mutableWidget['w'] = baseW * 2;
            dimensionUpdatedCount++;
          }
          if (mutableWidget['h'] === undefined || mutableWidget['h'] === null) {
            const minHRaw = mutableWidget['minH'] as unknown;
            const minH = typeof minHRaw === 'string' ? Number(minHRaw) : (minHRaw as number);
            const baseH = Number.isFinite(minH) && minH! > 0 ? (minH as number) : 2;
            mutableWidget['h'] = baseH * 2;
            dimensionUpdatedCount++;
          }
        }
      }
    }
    if (selectorUpdatedCount) {
      this.pushMsg(`[Upgrade] Updated ${selectorUpdatedCount} localStorage widget selector(s) to 'widget-host2'.`);
    }
    if (dimensionUpdatedCount) {
      this.pushMsg(`[Upgrade] Doubled grid metrics for ${dimensionUpdatedCount} non-zero (w/h/x/y) entries.`);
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

  /** A key of this browser's storage, as an older KIP left it; null when it has none. */
  private fromBrowser<T>(key: string): T {
    return readStoredJson(key) as T;
  }

  private pushMsg(msg: string) {
    this.messages.update(list => [...list, msg]);
  }

  private pushError(msg: string) {
    this.error.set(msg);
    this.pushMsg(msg);
  }
}

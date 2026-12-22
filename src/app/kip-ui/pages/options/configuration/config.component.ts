import { Component, computed, effect, inject, signal } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators, FormsModule, ReactiveFormsModule }    from '@angular/forms';

import { AuthenticationService } from '../../../../core/session/authentication.service';
import { ToastService } from '../../../../core/services/toast.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { DeviceConfigService } from '../../../../core/config/device-config.service';
import { IConfig } from '../../../../core/interfaces/app-settings.interfaces';
import { StorageService } from '../../../../core/services/storage.service';
import { HttpErrorResponse } from '@angular/common/http';
import { MatInput, MatInputModule } from '@angular/material/input';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatButton } from '@angular/material/button';
import { MatDivider } from '@angular/material/divider';
import { MatCard, MatCardContent } from '@angular/material/card';
import { RouterLink } from '@angular/router';

interface IRemoteConfig {
  scope: string,
  name: string
}

interface IRemoteConfigOption extends IRemoteConfig {
  key: string
}

@Component({
    selector: 'settings-config',
    templateUrl: './config.component.html',
    styleUrls: ['./config.component.scss'],
    imports: [RouterLink, FormsModule, MatCard, MatCardContent, MatDivider, MatButton, MatFormField, MatLabel, MatSelect, MatOption, MatInput, ReactiveFormsModule, MatInputModule]
})
export class SettingsConfigComponent {
  private settings = inject(SettingsService);
  private readonly deviceConfig = inject(DeviceConfigService);
  /** A display with device access keeps its connection configuration: its token is tied to its id (D17). */
  protected readonly canResetConnection = this.deviceConfig.canReset;
  private storageSvc = inject(StorageService);
  private toast = inject(ToastService);
  private auth = inject(AuthenticationService);
  private fb = inject(UntypedFormBuilder);

  private serverConfigListSignal = signal<IRemoteConfig[]>([]);

  protected readonly pageTitle: string = "Configurations";

  /** Server configurations need a signed-in user or device. */
  public readonly isSignedIn = this.auth.isSignedIn;

  public supportApplicationData = this.storageSvc.isAppDataSupported;
  public serverConfigOptions = computed<IRemoteConfigOption[]>(() => this.serverConfigListSignal().map((config) => ({
    scope: config.scope,
    name: config.name,
    key: `${config.scope}::${config.name}`
  })));
  public serverUpgradableConfigList: IRemoteConfig[] = [];

  public copyConfigForm: UntypedFormGroup = this.fb.group({
    sourceTarget: [{value: '', disabled: false}, Validators.required]
  });
  public storageLocation: string | null = null;
  public locations: string[] = ["Local Storage", "Server Storage"];

  public saveConfigName: string | null = null;
  public saveConfigScope: string | null = null;
  public deleteConfigKey: string | null = null;
  public jsonData: IConfig | null = null;

  private readonly authStateEffect = effect(() => {
    if (!this.supportApplicationData) {
      return;
    }

    if (this.auth.isSignedIn()) {
      // Only admins can save to Global.
      this.saveConfigScope = this.auth.isDeviceSession() && this.auth.isAdmin() ? 'global' : 'user';
      this.getServerConfigList();
      return;
    }

    this.deleteConfigKey = null;
  });

  public getServerConfigList(configFileVersionName?: number) {
    if (this.supportApplicationData) {
      this.storageSvc.listConfigs(configFileVersionName)
      .then((configs) => {
        // Filter out entries with scope 'user' and name 'default'
        const filteredConfigs = configs.filter(config => !(config.scope === 'user' && config.name === 'default'));

        // see if we have an old config file
        if(configFileVersionName) {
          this.serverUpgradableConfigList = filteredConfigs;
        } else {
          this.serverConfigListSignal.set(filteredConfigs);
        }
      })
      .catch((error: HttpErrorResponse) => {
        switch (error.status) {
          case 401:
            this.toast.show("Storage Service: " + error.statusText + ". Signal K configuration must meet the following requirements; 1) Security enabled. 2) Application Data Storage Interface: On. 3) Either Allow Readonly Access enabled, or connecting with a user.", 0, false, 'problem');
            break;

          default: this.toast.show("Cannot list configurations: " + error, 0, false, 'problem' );
            break;
        }
      });
    }
  }

  public async saveConfig(conf: IConfig, scope: string, name: string, dontRefreshConfigList?: boolean, forceSave?: boolean): Promise<boolean> {
    if (!this.supportApplicationData) {
      return false;
    }

    // Prevent saving with scope 'user' and name 'default'
    if ((scope === 'user' && name === 'default') && !forceSave) {
      this.toast.show("Saving configuration with scope 'user' and name 'default' is not allowed.", 0, false, 'problem');
      return false;
    }

    // setConfig posts to the server asynchronously. We must await it so callers
    // (upload, restore, save) only reload/refresh once the write has landed —
    // otherwise reloadApp() navigates away and aborts the in-flight request,
    // silently dropping the new configuration.
    try {
      await this.storageSvc.setConfig(scope, name, conf);
    } catch {
      this.toast.show("Configuration not saved to server", 0, false, 'problem');
      return false;
    }

    this.toast.show(`Configuration [${name}] saved to [${scope}] storage scope`, 1000, true, 'confirmation');
    if (!dontRefreshConfigList) {
      this.getServerConfigList();
    }
    return true;
  }

  /**
   * Save config to local storage
   */
  public saveToLocalstorage(config: IConfig) {
    if (config.app) {
      this.settings.replaceConfig("appConfig", config.app, false);
    }
    this.settings.replaceConfig("dashboardsConfig", config.dashboards, false);
    if (config.theme) {
      this.settings.replaceConfig("themeConfig", config.theme, false);
    }
  }

  public async copyConfig() {
    const sourceTarget = this.parseConfigKey(this.copyConfigForm.value.sourceTarget);
    if (!sourceTarget) {
      this.toast.show('Please select a valid configuration to restore.', 0, false, 'problem');
      return;
    }

    let conf: IConfig | null = null;
    try {
      await this.storageSvc.getConfig(sourceTarget.scope, sourceTarget.name)
      .then((config: IConfig) => {
        conf = config;
      });
    } catch (error: unknown) {
      const statusText = typeof error === 'object' && error && 'statusText' in error
        ? String((error as { statusText?: unknown }).statusText ?? 'Unknown error')
        : 'Unknown error';
      this.toast.show("Cannot retrieve server configuration: " + statusText, 0, false, 'problem');
      return;
    }

    if (!conf) {
      this.toast.show('Cannot retrieve server configuration.', 0, false, 'problem');
      return;
    }

    const saved = await this.saveConfig(conf, 'user', 'default', false, true);
    if (saved) {
      this.settings.reloadApp();
    }
  }

  public deleteConfigByKey(configKey: string) {
    const config = this.parseConfigKey(configKey);
    if (!config) {
      this.toast.show('Please select a valid configuration to delete.', 0, false, 'problem');
      return;
    }

    this.deleteConfig(config.scope, config.name);
  }

  public async deleteConfig (scope: string, name: string, forceConfigFileVersion?: number, dontRefreshConfigList?: boolean) {
    // Await the delete so we only report success and refresh the list once the
    // server has actually removed the entry; otherwise the dropdown can still
    // show the just-deleted configuration and a failed delete looks successful.
    try {
      await this.storageSvc.removeItem(scope, name, forceConfigFileVersion);
    } catch {
      this.toast.show(`Configuration [${name}] could not be deleted from [${scope}] storage scope`, 0, false, 'problem');
      return;
    }

    this.toast.show(`Configuration [${name}] deleted from [${scope}] storage scope`, 1000, false, 'confirmation');
    if (!dontRefreshConfigList) {
      this.getServerConfigList();
    }
  }

  private parseConfigKey(configKey: string | null): IRemoteConfig | null {
    if (!configKey) {
      return null;
    }

    const [scope, ...nameParts] = configKey.split('::');
    const name = nameParts.join('::');
    if (!scope || !name) {
      return null;
    }

    return { scope, name };
  }

  public resetConfigToDefault() {
    this.settings.resetSettings();
  }

  public resetConnectionToDefault() {
    if (this.deviceConfig.reset()) this.settings.reloadApp();
  }

  public loadDemoConfig() {
    this.settings.loadDemoConfig();
  }

  public getActiveConfig(): IConfig {
    let conf: IConfig;
    if (this.settings.configOnServer) {
      conf = this.getLocalConfigFromMemory();
    } else {
      conf = this.getLocalConfigFromLocalStorage();
    }
    return conf;
  }

  public getLocalConfigFromMemory(): IConfig {
    const localConfig: IConfig = {
      "app": this.settings.getAppConfig(),
      "dashboards": this.settings.getDashboardConfig(),
      "theme": this.settings.getThemeConfig(),
    };
    return localConfig;
  }

  public getLocalConfigFromLocalStorage(): IConfig {
    const localConfig: IConfig = {
      "app": this.settings.loadConfigFromLocalStorage('appConfig'),
      "dashboards": this.settings.loadConfigFromLocalStorage('dashboardsConfig'),
      "theme": this.settings.loadConfigFromLocalStorage('themeConfig'),
    };
    return localConfig;
  }

  public downloadJsonConfig(): void {
    const jsonData = this.getActiveConfig();
    const jsonString = JSON.stringify(jsonData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });

    const downloadURL = window.URL.createObjectURL(blob); // Generate a temporary download URL

    // Create an invisible <a> element and trigger the download
    const a = document.createElement('a');
    a.href = downloadURL;
    a.download = 'KipConfig.json'; // File name
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    window.URL.revokeObjectURL(downloadURL); // Cleanup memory
  }

  public uploadJsonConfig(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file && file.type === "application/json") {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          this.jsonData = JSON.parse(e.target?.result as string); // Parse JSON
        } catch (error) {
          this.toast.show("File does not contain valid JSON.", 0, false, 'problem');
          console.error("Invalid JSON file format:", error);
          return;
        }

        if (this.isSignedIn()) {
          if (!this.jsonData) {
            this.toast.show("Configuration not saved", 0, false, 'problem');
            return;
          }
          // Wait for the server write to complete before reloading; reloading
          // mid-request aborts the upload and leaves the old config in place.
          const saved = await this.saveConfig(this.jsonData, 'user', 'default', false, true);
          if (!saved) {
            return;
          }
        } else {
          if (!this.jsonData) {
            this.toast.show("Configuration not saved", 0, false, 'problem');
            return;
          }
          // localStorage.setItem can throw (quota exceeded, private mode). Contain
          // it here so it surfaces an error instead of escaping this async handler
          // as an unhandled rejection and silently skipping the reload.
          try {
            this.saveToLocalstorage(this.jsonData);
          } catch (error) {
            this.toast.show("Configuration not saved", 0, false, 'problem');
            console.error("Failed to save configuration to local storage:", error);
            return;
          }
        }
        this.settings.reloadApp();
      };
      reader.readAsText(file); // Read the file as text
    } else {
      this.toast.show("Please select a valid JSON file", 0, false, 'problem');
    }
  }

}

import { Component, computed, effect, inject, signal } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators, FormsModule, ReactiveFormsModule }    from '@angular/forms';

import { AuthenticationService } from '../../../../core/session/authentication.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ConfigService } from '../../../../core/config/config.service';
import { SessionScopeService } from '../../../../core/session/session-scope.service';
import { LocalConfigService } from '../../../../core/config/local-config.service';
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
  private readonly config = inject(ConfigService);
  private readonly sessionScope = inject(SessionScopeService);
  private readonly localConfig = inject(LocalConfigService);
  /** A display with device access keeps its connection configuration: its token is tied to its id (D17). */
  protected readonly canResetConnection = this.localConfig.canReset;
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

  public async saveConfig(conf: IConfig, scope: string, name: string, dontRefreshConfigList?: boolean): Promise<boolean> {
    if (!this.supportApplicationData) {
      return false;
    }

    // The active configuration is replaced through Restore or Upload, never saved as a backup.
    if (scope === 'user' && name === 'default') {
      this.toast.show("Saving configuration with scope 'user' and name 'default' is not allowed.", 0, false, 'problem');
      return false;
    }

    // Refresh the list only once the server has the backup.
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

    if (await this.config.replaceDocument(conf)) this.confirm(`Configuration "${sourceTarget.name}" restored.`);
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

  public async resetConfigToDefault(): Promise<void> {
    if (await this.config.resetConfiguration()) this.confirm('Configuration reset to default.');
  }

  public resetConnectionToDefault(): void {
    if (!this.localConfig.reset()) return;
    this.confirm('Connection settings reset.');
    // A user signs in on this display again: asked now, as a start would (L-C4).
    void this.sessionScope.signInIfNeeded();
  }

  public async loadDemoConfig(): Promise<void> {
    if (await this.config.loadDemo()) this.confirm('Demo configuration loaded.');
  }

  /** The configuration as it is now: what a backup saves and the download gives. */
  public getActiveConfig(): IConfig {
    return this.config.currentDocument();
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
    this.confirm(`Configuration downloaded as ${a.download}.`);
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

        if (!this.jsonData) {
          this.toast.show("Configuration not saved", 0, false, 'problem');
          return;
        }
        // On the server or in this browser, as the session's access says; KIP shows it once it is saved. A file
        // that is not a whole configuration is refused, and told.
        if (await this.config.replaceDocument(this.jsonData)) this.confirm(`Configuration uploaded from ${file.name}.`);
      };
      reader.readAsText(file); // Read the file as text
    } else {
      this.toast.show("Please select a valid JSON file", 0, false, 'problem');
    }
  }

  /** Confirms a done action briefly. A refused one is told where it is refused. */
  private confirm(message: string): void {
    this.toast.show(message, 3000, true, 'confirmation');
  }
}

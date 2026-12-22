import { Component, inject, OnDestroy, OnInit, signal, Signal, computed, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver, Breakpoints, BreakpointState } from '@angular/cdk/layout';
import { AppService } from '../../../../core/services/app-service';
import { ToastService } from '../../../../core/services/toast.service';
import { ConfigService } from '../../../../core/config/config.service';
import { MIN_NIGHT_MODE_BRIGHTNESS } from '../../../../core/config/config-settings';
import { PluginConfigClientService } from '../../../../core/services/plugin-config-client.service';
import { IPluginApiFailure, ISignalkPlugin } from '../../../../core/interfaces/signalk-plugin-config.interfaces';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSelectModule } from '@angular/material/select';
import { MatRadioModule } from '@angular/material/radio';
import { SignalKConnectionService } from '../../../../core/services/signalk-connection.service';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { compare } from 'compare-versions';
import { WidgetTitleComponent } from '../../../../widget-kit/layout/widget-title/widget-title.component';
import type { WidgetTitleSize } from '../../../../core/interfaces/app-settings.interfaces';
import { HistoryApiClientService, KIP_HISTORY_PROVIDER_ID } from '../../../../core/services/history-api-client.service';


/**
 * Settings › Display. Each change applies and is saved at once; the instance name when the user leaves its field.
 */
@Component({
    selector: 'settings-display',
    templateUrl: './display.component.html',
    styleUrls: ['./display.component.scss'],
    imports: [
        FormsModule,
        MatIconModule,
        MatSliderModule,
        MatExpansionModule,
        MatInputModule,
        MatSlideToggleModule,
        MatSelectModule,
        MatRadioModule,
        WidgetTitleComponent
    ],
})
export class SettingsDisplayComponent implements OnInit, OnDestroy {
  private readonly DERIVED_DATA_PLUGIN_ID = 'derived-data';
  private readonly LIGHT_THEME_NAME = "light-theme";
  private readonly app = inject(AppService);
  private readonly toast = inject(ToastService);
  protected readonly config = inject(ConfigService);
  protected readonly settings = this.config.settings;
  private readonly responsive = inject(BreakpointObserver);
  private readonly pluginConfig = inject(PluginConfigClientService);
  private readonly historyApi = inject(HistoryApiClientService);
  private readonly server = inject(SignalKConnectionService);
  private readonly auth = inject(AuthenticationService);
  /** Only an administrator may read and change plugins (Automatic Night Mode's plugin). */
  protected readonly isAdmin = this.auth.isAdmin;
  /** Remote control publishes this display on the server: it needs Read/Write. */
  protected readonly canWrite = this.auth.canWrite;
  protected isPhonePortrait: Signal<BreakpointState>;
  protected isHistoryApiSupported = computed<boolean>(() => {
    const version = this.server.serverVersion$.getValue();
    return version ? compare(version, '2.22.1', ">=") : false;
  });
  /** On while its plugin requirement is checked; back off when it is not met. */
  protected readonly autoNightMode = linkedSignal(() => this.settings.autoNightMode());
  protected hasDayNightSource = this.app.hasDayNightSource;
  protected readonly minBrightness = MIN_NIGHT_MODE_BRIGHTNESS;
  protected readonly isLightTheme = computed(() => this.settings.themeName() === this.LIGHT_THEME_NAME);
  protected readonly widgetTitleSizes: { value: WidgetTitleSize; label: string }[] = [
    { value: 'small', label: 'Small' },
    { value: 'medium', label: 'Medium' },
    { value: 'large', label: 'Large' },
    { value: 'proportional', label: 'Proportional' }
  ];
  /** On, without a name yet: saved once the name is given. */
  protected readonly isRemoteControl = linkedSignal(() => this.settings.isRemoteControl());
  protected readonly instanceName = linkedSignal(() => this.settings.instanceName());
  /** The KIP plugin is one of the server's History providers. Until the server answers, KIP is offered. */
  protected isKipHistoryProviderAvailable = signal<boolean>(true);
  // Guards concurrent plugin enable checks to avoid stale promise handlers mutating state
  private _pluginCheckSeq = 0;

  constructor() {
    this.isPhonePortrait = toSignal(this.responsive.observe(Breakpoints.HandsetPortrait), { initialValue: { matches: false, breakpoints: {} } });
  }

  ngOnInit() {
    void this.checkKipHistoryProvider();
  }

  ngOnDestroy(): void {
    // Leaving the page does not blur the name field: what was typed is kept.
    this.saveRemoteControl();
    // A drag cut by leaving the page fires no change: the saved brightness applies again.
    this.app.brightnessPreview.set(null);
  }

  protected setLightTheme(light: boolean): void {
    this.config.setSettings({ themeName: light ? this.LIGHT_THEME_NAME : '' });
  }

  /** Turning it off applies at once; turning it on first checks that sun data can arrive. */
  protected setAutoNightMode(enabled: boolean): void {
    this.autoNightMode.set(enabled);
    const seq = ++this._pluginCheckSeq;
    if (!enabled) {
      this.config.setSettings({ autoNightMode: false });
      return;
    }
    void this.validateAndSaveAutoNightMode(seq);
  }

  /** Turning it off forgets the name; turning it on waits for a name. */
  protected setRemoteControl(enabled: boolean): void {
    this.isRemoteControl.set(enabled);
    if (enabled) {
      this.saveRemoteControl();
    } else {
      this.instanceName.set('');
      this.config.setSettings({ isRemoteControl: false, instanceName: '' });
    }
  }

  /** Saves remote control once it has a name: other KIP displays list this one by it. */
  protected saveRemoteControl(): void {
    const name = this.instanceName();
    if (this.isRemoteControl() && name) this.config.setSettings({ isRemoteControl: true, instanceName: name });
  }

  /** While the slider moves: the brightness shows, in day mode too. */
  protected previewBrightness(value: number): void {
    this.app.brightnessPreview.set(value);
  }

  /** Once the slider is let go (by pointer, or a key): saved, and the preview ends. */
  protected saveBrightness(value: number): void {
    this.config.setSettings({ nightModeBrightness: value });
    this.app.brightnessPreview.set(null);
  }

  private async validateAndSaveAutoNightMode(seq: number): Promise<void> {
    const isValid = await this.validateAndHandleAutoNightRequirement(seq);
    if (seq !== this._pluginCheckSeq) return;

    if (isValid) {
      this.config.setSettings({ autoNightMode: true });
    } else {
      this.autoNightMode.set(false);
    }
  }

  private async checkKipHistoryProvider(): Promise<void> {
    const providers = await this.historyApi.getProviders();
    this.isKipHistoryProviderAvailable.set(providers?.includes(KIP_HISTORY_PROVIDER_ID) ?? false);
  }

  private async validateAndHandleAutoNightRequirement(seq: number): Promise<boolean> {
    // Sun data already arrives (from Derived Data or another source): nothing to check.
    if (this.hasDayNightSource()) return true;
    if (!this.isAdmin()) return this.checkAutoNightWithoutAdmin(seq);
    const pluginResult = await this.pluginConfig.getPlugin(this.DERIVED_DATA_PLUGIN_ID);
    if (seq !== this._pluginCheckSeq) return false;

    if (!pluginResult.ok) {
      const pluginFailure = pluginResult as IPluginApiFailure;
      if (pluginFailure.error.reason === 'not-found') {
        this.toast.show(
          'Automatic Night Mode requires the Signal K Derived Data plugin. This requirement is missing and must be installed manually by the user.',
          0,
          false,
          'problem'
        );
        return false;
      }

      this.toast.show(
        `Failed to validate Automatic Night Mode requirements: ${pluginFailure.error.message}`,
        0,
        false,
        'problem'
      );
      return false;
    }

    const plugin = pluginResult.data;
    const sunFlagPath = this.resolveEnvironmentSunFlagPath(plugin.state.configuration);
    const isSunFlagEnabled = this.readBooleanByPath(plugin.state.configuration, sunFlagPath) === true;

    if (plugin.state.enabled && isSunFlagEnabled) {
      return true;
    }

    // Build precise message based on what needs to be changed
    const needsEnable = !plugin.state.enabled;
    const needsSunFlag = !isSunFlagEnabled;
    let message: string;

    if (needsEnable && needsSunFlag) {
      message = "To enable Automatic Night Mode, the Derived Data plugin must be enabled and the environment.sun path must be set to true. Do you wish to enable & and activate the path?";
    } else if (needsEnable) {
      message = "To enable Automatic Night Mode, the Derived Data plugin must be enabled. Do you wish to enable the plugin?";
    } else {
      message = "To enable Automatic Night Mode, the environment.sun path in the Derived Data plugin must be activated. Do you wish to activate the path?";
    }

    return new Promise<boolean>((resolve) => {
      const promptRef = this.toast.show(message, 0, false, 'issue', 'Ok');

      promptRef.onAction().subscribe(() => {
        void this.enableAndConfigureAutoNight(plugin, sunFlagPath, seq, resolve);
      });

      promptRef.afterDismissed().subscribe((dismissal) => {
        if (!dismissal.dismissedByAction) {
          resolve(false);
        }
      });
    });
  }

  /**
   * Automatic Night Mode for a session that may not change plugins: the list every session may read says whether
   * the Derived Data plugin is there and enabled. If not, the user is told to ask an administrator.
   */
  private async checkAutoNightWithoutAdmin(seq: number): Promise<boolean> {
    const states = await this.pluginConfig.getPluginStates();
    if (seq !== this._pluginCheckSeq) return false;
    if (states?.get(this.DERIVED_DATA_PLUGIN_ID)) return true;
    const missing = states?.has(this.DERIVED_DATA_PLUGIN_ID) ? 'enabled' : 'installed';
    this.toast.acknowledge(`Automatic Night Mode needs the Derived Data plugin, which is not ${missing}. You are not an administrator: ask one to ${missing === 'enabled' ? 'enable' : 'install'} it.`);
    return false;
  }

  private async enableAndConfigureAutoNight(plugin: ISignalkPlugin, sunFlagPath: string[], seq: number, resolve: (value: boolean) => void): Promise<void> {
    const nextConfiguration = this.cloneConfig(plugin.state.configuration);
    this.writeBooleanByPath(nextConfiguration, sunFlagPath, true);

    const saveResult = await this.pluginConfig.savePluginConfig(plugin.id, {
      configuration: nextConfiguration,
      enabled: true
    });

    if (seq !== this._pluginCheckSeq) {
      resolve(false);
      return;
    }

    if (!saveResult.ok) {
      const saveFailure = saveResult as IPluginApiFailure;
      this.toast.show(
        `Failed to enable and configure Derived Data plugin: ${saveFailure.error.message}`,
        0,
        false,
        'problem'
      );
      resolve(false);
      return;
    }

    this.toast.show('Automatic Night Mode dependency enabled and configured.', 3000, true, 'confirmation');
    resolve(true);
  }

  private resolveEnvironmentSunFlagPath(configuration: Record<string, unknown>): string[] {
    const detectedPath = this.findBooleanSunPath(configuration);
    return detectedPath ?? ['sun'];
  }

  private findBooleanSunPath(obj: Record<string, unknown>, pathPrefix: string[] = []): string[] | null {
    const exactSunBoolean = Object.entries(obj).find(([key, value]) => key.toLowerCase() === 'sun' && typeof value === 'boolean');
    if (exactSunBoolean) {
      return [...pathPrefix, exactSunBoolean[0]];
    }

    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'boolean' && key.toLowerCase().includes('sun')) {
        return [...pathPrefix, key];
      }

      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const nested = this.findBooleanSunPath(value as Record<string, unknown>, [...pathPrefix, key]);
        if (nested) {
          return nested;
        }
      }
    }

    return null;
  }

  private readBooleanByPath(obj: Record<string, unknown>, path: string[]): boolean | null {
    let current: unknown = obj;
    for (const segment of path) {
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return null;
      }
      current = (current as Record<string, unknown>)[segment];
    }
    return typeof current === 'boolean' ? current : null;
  }

  private writeBooleanByPath(obj: Record<string, unknown>, path: string[], value: boolean): void {
    if (path.length === 0) return;

    let current: Record<string, unknown> = obj;
    for (let index = 0; index < path.length - 1; index++) {
      const key = path[index];
      const next = current[key];
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        current[key] = {};
      }
      current = current[key] as Record<string, unknown>;
    }
    current[path[path.length - 1]] = value;
  }

  private cloneConfig(configuration: Record<string, unknown>): Record<string, unknown> {
    return JSON.parse(JSON.stringify(configuration || {})) as Record<string, unknown>;
  }
}

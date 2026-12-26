import { Component, inject, OnDestroy, OnInit, signal, computed, linkedSignal } from '@angular/core';
import { ThemeService } from '../../../../core/theme/theme.service';
import { ToastService } from '../../../../core/ui/toast.service';
import { ConfigService } from '../../../../core/config/config.service';
import { MIN_NIGHT_MODE_BRIGHTNESS } from '../../../../core/config/config-settings';
import { DerivedDataService, type TSunDataState } from '../../../../core/plugin/derived-data.service';
import type { ISignalkPlugin } from '../../../../core/plugin/plugin-config-client.service';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatInputModule } from '@angular/material/input';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSelectModule } from '@angular/material/select';
import { MatRadioModule } from '@angular/material/radio';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { WidgetTitleComponent } from '../../../../widget-kit/layout/widget-title/widget-title.component';
import { InvalidErrorStateMatcher } from '../../../../widget-kit/options/invalid-error-state-matcher';
import type { WidgetTitleSize } from '../../../../core/interfaces/app-settings.interfaces';
import { HistoryApiClientService, KIP_HISTORY_PROVIDER_ID } from '../../../../core/history/history-api-client.service';


/**
 * Settings › Display. Each change applies and is saved at once; the instance name when the user leaves its field. A
 * field in error shows it at once, as in the widget options: Remote Control turned on says right away that it needs a name.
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
    providers: [{ provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher }],
})
export class SettingsDisplayComponent implements OnInit, OnDestroy {
  private readonly LIGHT_THEME_NAME = "light-theme";
  private readonly themeService = inject(ThemeService);
  private readonly toast = inject(ToastService);
  protected readonly config = inject(ConfigService);
  protected readonly settings = this.config.settings;
  private readonly derivedData = inject(DerivedDataService);
  private readonly historyApi = inject(HistoryApiClientService);
  private readonly auth = inject(AuthenticationService);
  /** Only an administrator may read and change plugins (Automatic Night Mode's plugin). */
  protected readonly isAdmin = this.auth.isAdmin;
  /** Remote control publishes this display on the server: it needs Read/Write. */
  protected readonly canWrite = this.auth.canWrite;
  /** On while its plugin requirement is checked; back off when it is not met. */
  protected readonly autoNightMode = linkedSignal(() => this.settings.autoNightMode());
  protected hasDayNightSource = this.themeService.hasDayNightSource;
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


  ngOnInit() {
    void this.checkKipHistoryProvider();
  }

  ngOnDestroy(): void {
    // Leaving the page does not blur the name field: what was typed is kept.
    this.saveRemoteControl();
    // A drag cut by leaving the page fires no change: the saved brightness applies again.
    this.themeService.brightnessPreview.set(null);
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
    this.themeService.brightnessPreview.set(value);
  }

  /** Once the slider is let go (by pointer, or a key): saved, and the preview ends. */
  protected saveBrightness(value: number): void {
    this.config.setSettings({ nightModeBrightness: value });
    this.themeService.brightnessPreview.set(null);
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
    const isAdmin = this.isAdmin();
    const sun = await this.derivedData.checkSun();
    if (seq !== this._pluginCheckSeq) return false;

    if (sun.status === 'ready') return true;
    if (sun.status === 'to-turn-on') return this.askToTurnOnSun(sun, seq);
    if (sun.status === 'failed') {
      this.toast.show(`Failed to validate Automatic Night Mode requirements: ${sun.message}`, 0, false, 'problem');
    } else if (isAdmin) {
      this.toast.show(
        'Automatic Night Mode requires the Signal K Derived Data plugin. This requirement is missing and must be installed manually by the user.',
        0,
        false,
        'problem'
      );
    } else {
      const [lacks, action] = sun.status === 'disabled' ? ['enabled', 'enable'] : ['installed', 'install'];
      this.toast.acknowledge(`Automatic Night Mode needs the Derived Data plugin, which is not ${lacks}. You are not an administrator: ask one to ${action} it.`);
    }
    return false;
  }

  /** Asks to turn on what the plugin lacks. Resolves to true once it is on. */
  private askToTurnOnSun({ plugin, pluginOn, sunOn }: Extract<TSunDataState, { status: 'to-turn-on' }>, seq: number): Promise<boolean> {
    let message: string;
    if (!pluginOn && !sunOn) {
      message = "To enable Automatic Night Mode, the Derived Data plugin must be enabled and the environment.sun path must be set to true. Do you wish to enable the plugin and activate the path?";
    } else if (!pluginOn) {
      message = "To enable Automatic Night Mode, the Derived Data plugin must be enabled. Do you wish to enable the plugin?";
    } else {
      message = "To enable Automatic Night Mode, the environment.sun path in the Derived Data plugin must be activated. Do you wish to activate the path?";
    }

    return new Promise<boolean>((resolve) => {
      const promptRef = this.toast.show(message, 0, false, 'issue', 'Ok');

      promptRef.onAction().subscribe(() => {
        void this.turnOnSun(plugin, seq).then(resolve);
      });

      promptRef.afterDismissed().subscribe((dismissal) => {
        if (!dismissal.dismissedByAction) {
          resolve(false);
        }
      });
    });
  }

  private async turnOnSun(plugin: ISignalkPlugin, seq: number): Promise<boolean> {
    const failure = await this.derivedData.turnOnSun(plugin);
    if (seq !== this._pluginCheckSeq) return false;

    if (failure !== null) {
      this.toast.show(`Failed to enable and configure Derived Data plugin: ${failure}`, 0, false, 'problem');
      return false;
    }

    this.toast.show('Automatic Night Mode dependency enabled and configured.', 3000, true, 'confirmation');
    return true;
  }
}

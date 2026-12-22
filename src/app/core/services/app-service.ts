import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { BehaviorSubject } from 'rxjs';
import { ConfigService } from '../config/config.service';
import { DEFAULT_WIDGET_TITLE_SIZE, WIDGET_TITLE_SIZES } from '../interfaces/app-settings.interfaces';
import { DataService } from './data.service';
import { toSignal } from '@angular/core/rxjs-interop';
import packageInfo from '../../../../package.json';

/**
 * Kip theme hex colors
 *
 * @export
 * @interface ITheme
 */
export interface ITheme {
  blue: string,
  blueDim: string,
  blueDimmer: string,
  green: string,
  greenDim: string,
  greenDimmer: string,
  purple: string,
  purpleDim: string,
  purpleDimmer: string,
  yellow: string,
  yellowDim: string,
  yellowDimmer: string,
  pink: string,
  pinkDim: string,
  pinkDimmer: string,
  orange: string,
  orangeDim: string,
  orangeDimmer: string,
  contrast: string,
  contrastDim: string,
  contrastDimmer: string,
  grey: string,
  greyDim: string,
  greyDimmer: string,
  port: string,
  starboard: string,
  zoneNominal: string,
  zoneAlert: string,
  zoneWarn: string,
  zoneAlarm: string,
  zoneEmergency: string,
  background: string,
  cardColor: string,
}

@Injectable({
  providedIn: 'root'
})
export class AppService {
  private static readonly EMPTY_THEME: ITheme = {
    blue: '',
    blueDim: '',
    blueDimmer: '',
    green: '',
    greenDim: '',
    greenDimmer: '',
    purple: '',
    purpleDim: '',
    purpleDimmer: '',
    yellow: '',
    yellowDim: '',
    yellowDimmer: '',
    pink: '',
    pinkDim: '',
    pinkDimmer: '',
    orange: '',
    orangeDim: '',
    orangeDimmer: '',
    contrast: '',
    contrastDim: '',
    contrastDimmer: '',
    grey: '',
    greyDim: '',
    greyDimmer: '',
    port: '',
    starboard: '',
    zoneNominal: '',
    zoneAlert: '',
    zoneWarn: '',
    zoneAlarm: '',
    zoneEmergency: '',
    background: '',
    cardColor: ''
  };

  private readonly MODE_PATH: string = 'self.environment.mode';
  /** Sun phase from the Derived Data plugin: nauticalDawn, dawn, sunrise, day, sunset, dusk, nauticalDusk or night. */
  private readonly SUN_PATH: string = 'self.environment.sun';
  private static readonly TWILIGHT_SUN_PHASES = ['sunset', 'dusk', 'dawn'];
  private static readonly NIGHT_SUN_PHASES = ['nauticalDusk', 'nauticalDawn', 'night'];
  public readonly configurableThemeColors: {label: string, value: string}[] = [
    {label: "Contrast", value: "contrast"},
    {label: "Blue", value: "blue"},
    {label: "Green", value: "green"},
    {label: "Orange", value: "orange"},
    {label: "Yellow", value: "yellow"},
    {label: "Pink", value: "pink"},
    {label: "Purple", value: "purple"},
    {label: "Grey", value: "grey"}
  ];
  public readonly cssThemeColorRoles$ = new BehaviorSubject<ITheme>(AppService.EMPTY_THEME);
  private _cssThemeColorRoles: ITheme = AppService.EMPTY_THEME;
  private readonly _settings = inject(ConfigService).settings;
  private readonly _data = inject(DataService);
  private readonly _iconRegistry = inject(MatIconRegistry);
  private readonly _sanitizer = inject(DomSanitizer);
  public isNightMode = signal<boolean>(false);
  /** Auto mode between day and night (sunset, dusk, dawn): the Dark theme without the night tint. */
  private readonly isTwilight = signal<boolean>(false);
  /** A brightness shown while the user chooses it (Settings › Display), in place of the saved one; null otherwise. */
  public readonly brightnessPreview = signal<number | null>(null);
  private _environmentMode = toSignal(this._data.subscribePath(this.MODE_PATH, 'default'));
  private _environmentSun = toSignal(this._data.subscribePath(this.SUN_PATH, 'default'));

  /** True once Signal K publishes a sun phase or day/night mode, which automatic night mode needs. */
  public readonly hasDayNightSource = computed(() =>
    this._environmentSun()?.data?.value != null || this._environmentMode()?.data?.value != null);

  private lastAutoPhase: string | null = null;

  public readonly appVersion = signal<string>(packageInfo.version);
  public readonly browserVersion = signal<string>('Unknown');
  public readonly osVersion = signal<string>('Unknown');

  constructor() {
    // Register SVG icon set globally (only once)
    this._iconRegistry.addSvgIconSet(
      this._sanitizer.bypassSecurityTrustResourceUrl('assets/svg/icons.svg')
    );

    // Applies the theme classes and re-reads the colour roles whenever the theme, night mode,
    // twilight or red night mode changes, so widgets drawing with ITheme values follow along.
    effect(() => {
      this._settings.themeName();
      this._settings.redNightMode();
      this.isNightMode();
      this.isTwilight();
      untracked(() => this.toggleDayNightMode());
    });

    // Brightness: dimmed in night mode (not red-only), else full; a preview wins while the user chooses it.
    effect(() => {
      const preview = this.brightnessPreview();
      const night = this.isNightMode();
      const dim = night && !this._settings.redNightMode();
      const level = this._settings.nightModeBrightness();
      untracked(() => {
        if (preview !== null) this.setBrightness(preview, night);
        else this.setBrightness(dim ? level : 1, dim);
      });
    });

    // Size of the widget titles: a class that sets it for all of them (widget-title/_title-tokens.scss).
    effect(() => {
      const chosen = this._settings.widgetTitleSize() ?? DEFAULT_WIDGET_TITLE_SIZE;
      for (const size of WIDGET_TITLE_SIZES) {
        document.body.classList.toggle(`kip-titles-${size}`, size === chosen);
      }
    });

    // Auto mode: the sun phase (when published) gives three steps, day -> twilight -> night;
    // otherwise environment.mode gives day / night.
    effect(() => {
      const sun = this._environmentSun()?.data?.value;
      const mode = this._environmentMode()?.data?.value;
      const auto = this._settings.autoNightMode();

      untracked(() => {
        if (!auto) {
          // Twilight only exists in auto mode. Forget the last phase so switching auto mode back
          // on applies the current one straight away.
          this.lastAutoPhase = null;
          this.isTwilight.set(false);
          return;
        }
        let phase: string | null = null;
        if (typeof sun === 'string') {
          phase = AppService.NIGHT_SUN_PHASES.includes(sun) ? 'night'
            : AppService.TWILIGHT_SUN_PHASES.includes(sun) ? 'twilight' : 'day';
        } else if (typeof mode === 'string') {
          phase = mode === 'night' ? 'night' : 'day';
        }
        if (phase === null || this.lastAutoPhase === phase) return; // No change
        this.lastAutoPhase = phase;
        this.isNightMode.set(phase === 'night');
        this.isTwilight.set(phase === 'twilight');
      });
    });

    this.readThemeCssRoleVariables();
    this._cssThemeColorRoles = this.cssThemeColorRoles$.getValue();

    this.browserVersion.set(this.getBrowserVersion());
    this.osVersion.set(this.getOSVersion());

    console.log("*********** KIP Version Information ***********");
    console.log(`** App Version: ${this.appVersion()}`);
    console.log(`** Browser Version: ${this.browserVersion()}`);
    console.log(`** OS Version: ${this.osVersion()}`);
    console.log("***********************************************");
  }

  private readThemeCssRoleVariables(): void {
    const root = document.body;
    const computedStyle = getComputedStyle(root);
    const cssThemeRolesColor: ITheme = {
      background: computedStyle.getPropertyValue('--mat-sys-background').trim(),
      cardColor: computedStyle.getPropertyValue('--kip-widget-card-background-color').trim(),
      blue: computedStyle.getPropertyValue('--kip-blue-color').trim(),
      blueDim: computedStyle.getPropertyValue('--kip-blue-dim-color').trim(),
      blueDimmer: computedStyle.getPropertyValue('--kip-blue-dimmer-color').trim(),
      green: computedStyle.getPropertyValue('--kip-green-color').trim(),
      greenDim: computedStyle.getPropertyValue('--kip-green-dim-color').trim(),
      greenDimmer: computedStyle.getPropertyValue('--kip-green-dimmer-color').trim(),
      grey: computedStyle.getPropertyValue('--kip-grey-color').trim(),
      greyDim: computedStyle.getPropertyValue('--kip-grey-dim-color').trim(),
      greyDimmer: computedStyle.getPropertyValue('--kip-grey-dimmer-color').trim(),
      orange: computedStyle.getPropertyValue('--kip-orange-color').trim(),
      orangeDim: computedStyle.getPropertyValue('--kip-orange-dim-color').trim(),
      orangeDimmer: computedStyle.getPropertyValue('--kip-orange-dimmer-color').trim(),
      pink: computedStyle.getPropertyValue('--kip-pink-color').trim(),
      pinkDim: computedStyle.getPropertyValue('--kip-pink-dim-color').trim(),
      pinkDimmer: computedStyle.getPropertyValue('--kip-pink-dimmer-color').trim(),
      purple: computedStyle.getPropertyValue('--kip-purple-color').trim(),
      purpleDim: computedStyle.getPropertyValue('--kip-purple-dim-color').trim(),
      purpleDimmer: computedStyle.getPropertyValue('--kip-purple-dimmer-color').trim(),
      contrast: computedStyle.getPropertyValue('--kip-contrast-color').trim(),
      contrastDim: computedStyle.getPropertyValue('--kip-contrast-dim-color').trim(),
      contrastDimmer: computedStyle.getPropertyValue('--kip-contrast-dimmer-color').trim(),
      yellow: computedStyle.getPropertyValue('--kip-yellow-color').trim(),
      yellowDim: computedStyle.getPropertyValue('--kip-yellow-dim-color').trim(),
      yellowDimmer: computedStyle.getPropertyValue('--kip-yellow-dimmer-color').trim(),
      port: computedStyle.getPropertyValue('--kip-port-color').trim(),
      starboard: computedStyle.getPropertyValue('--kip-starboard-color').trim(),
      zoneNominal: computedStyle.getPropertyValue('--kip-zone-nominal-color').trim(),
      zoneAlert: computedStyle.getPropertyValue('--kip-zone-alert-color').trim(),
      zoneWarn: computedStyle.getPropertyValue('--kip-zone-warn-color').trim(),
      zoneAlarm: computedStyle.getPropertyValue('--kip-zone-alarm-color').trim(),
      zoneEmergency: computedStyle.getPropertyValue('--kip-zone-emergency-color').trim(),
    };
    this.cssThemeColorRoles$.next(cssThemeRolesColor);
  }

  public get cssThemeColors() : ITheme {
    return this._cssThemeColorRoles;
  }

  private setBrightness(brightness: number, applyNightFilters = false): void {
    const appFilterWrapper = document.body;

    // Set the brightness level
    appFilterWrapper.style.setProperty('--kip-nightModeBrightness', `${brightness}`);

    // Apply sepia and hue-rotate filters if night mode is active
    const additionalFilters = applyNightFilters ? ' sepia(0.5) hue-rotate(-30deg)' : '';
    appFilterWrapper.style.setProperty('--kip-nightModeFilters', additionalFilters);
  }

  /** Turns night mode on or off by hand. When KIP follows the sun, until its next phase. */
  public toggleNightMode(): void {
    this.isNightMode.update(isNight => !isNight);
  }

  /**
   * Applies the theme classes for the current state: the chosen theme by day, Dark at twilight
   * and at night so a bright Light theme is never shown after sunset. Night mode also uses the
   * red-only theme when chosen.
   */
  private toggleDayNightMode(): void {
    const night = this.isNightMode();
    const redNight = night && this._settings.redNightMode();
    const afterDark = night || this.isTwilight();

    document.body.classList.toggle('night-theme', redNight);
    document.body.classList.toggle('light-theme', !afterDark && this._settings.themeName() === 'light-theme');

    this.readThemeCssRoleVariables();
    this._cssThemeColorRoles = this.cssThemeColorRoles$.getValue();
  }

  /**
   * Helper method to get the browser version.
   */
  private getBrowserVersion(): string {
    const userAgent = navigator.userAgent;
    let browser = 'Unknown';

    if (userAgent.includes('Edg')) {
      browser = `Edge ${userAgent.match(/Edg\/(\d+)/)?.[1]}`;
    } else if (userAgent.includes('Chrome') && !userAgent.includes('Edg') && !userAgent.includes('Chromium')) {
      browser = `Chrome ${userAgent.match(/Chrome\/(\d+)/)?.[1]}`;
    } else if (userAgent.includes('Chromium')) {
      browser = `Chromium ${userAgent.match(/Chromium\/(\d+)/)?.[1]}`;
    } else if (userAgent.includes('Firefox')) {
      browser = `Firefox ${userAgent.match(/Firefox\/(\d+)/)?.[1]}`;
    } else if (userAgent.includes('Safari') && !userAgent.includes('Chrome') && !userAgent.includes('Chromium')) {
      browser = `Safari ${userAgent.match(/Version\/(\d+)/)?.[1]}`;
    } else if (userAgent.includes('Opera') || userAgent.includes('OPR')) {
      browser = `Opera ${userAgent.match(/(Opera|OPR)\/(\d+)/)?.[2]}`;
    }

    return browser;
  }

  /**
   * Helper method to get the OS version.
   */
  private getOSVersion(): string {
    const platform = navigator.platform;
    const userAgent = navigator.userAgent;

    if (platform.startsWith('Mac')) {
      return 'macOS';
    } else if (platform.startsWith('Win')) {
      return 'Windows';
    } else if (/Linux/.test(platform)) {
      // Check for Raspberry Pi identifiers in the userAgent or platform
      if (
        userAgent.includes('ARM') ||
        userAgent.includes('aarch64') ||
        userAgent.includes('Raspberry') ||
        platform.includes('armv7l') ||
        platform.includes('armv8l')
      ) {
        return 'Raspberry Pi';
      }
      return 'Linux';
    } else {
      return 'Unknown OS';
    }
  }
}

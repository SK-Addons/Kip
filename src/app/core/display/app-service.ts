import { computed, effect, inject, signal, untracked, Service } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ConfigService } from '../config/config.service';
import { DEFAULT_WIDGET_TITLE_SIZE, WIDGET_TITLE_SIZES } from '../interfaces/app-settings.interfaces';
import { DataService } from '../data/data.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { browserName, osName } from './platform.util';
import packageInfo from '../../../../package.json';

/** The colours of the theme, and the CSS variable each one is read from. */
const THEME_COLORS = {
  background: '--mat-sys-background',
  cardColor: '--kip-widget-card-background-color',
  blue: '--kip-blue-color',
  blueDim: '--kip-blue-dim-color',
  blueDimmer: '--kip-blue-dimmer-color',
  green: '--kip-green-color',
  greenDim: '--kip-green-dim-color',
  greenDimmer: '--kip-green-dimmer-color',
  grey: '--kip-grey-color',
  greyDim: '--kip-grey-dim-color',
  greyDimmer: '--kip-grey-dimmer-color',
  orange: '--kip-orange-color',
  orangeDim: '--kip-orange-dim-color',
  orangeDimmer: '--kip-orange-dimmer-color',
  pink: '--kip-pink-color',
  pinkDim: '--kip-pink-dim-color',
  pinkDimmer: '--kip-pink-dimmer-color',
  purple: '--kip-purple-color',
  purpleDim: '--kip-purple-dim-color',
  purpleDimmer: '--kip-purple-dimmer-color',
  contrast: '--kip-contrast-color',
  contrastDim: '--kip-contrast-dim-color',
  contrastDimmer: '--kip-contrast-dimmer-color',
  yellow: '--kip-yellow-color',
  yellowDim: '--kip-yellow-dim-color',
  yellowDimmer: '--kip-yellow-dimmer-color',
  port: '--kip-port-color',
  starboard: '--kip-starboard-color',
  zoneNominal: '--kip-zone-nominal-color',
  zoneAlert: '--kip-zone-alert-color',
  zoneWarn: '--kip-zone-warn-color',
  zoneAlarm: '--kip-zone-alarm-color',
  zoneEmergency: '--kip-zone-emergency-color'
} as const;

/** The colours of the theme shown now, for what is not drawn with CSS: hex values, or as the variable gives them. */
export type ITheme = Record<keyof typeof THEME_COLORS, string>;

/** Reads every colour of the theme with `read`, given its CSS variable. */
function themeOf(read: (variable: string) => string): ITheme {
  return Object.fromEntries(Object.entries(THEME_COLORS).map(([name, variable]) => [name, read(variable)])) as ITheme;
}

@Service({ autoProvided: false })
export class AppService {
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
  public readonly cssThemeColorRoles$ = new BehaviorSubject<ITheme>(themeOf(() => ''));
  private readonly _settings = inject(ConfigService).settings;
  private readonly _data = inject(DataService);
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
  public readonly browserVersion = signal<string>(browserName(navigator));
  public readonly osVersion = signal<string>(osName(navigator));

  constructor() {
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

    console.log("*********** KIP Version Information ***********");
    console.log(`** App Version: ${this.appVersion()}`);
    console.log(`** Browser Version: ${this.browserVersion()}`);
    console.log(`** OS Version: ${this.osVersion()}`);
    console.log("***********************************************");
  }

  private readThemeCssRoleVariables(): void {
    const style = getComputedStyle(document.body);
    this.cssThemeColorRoles$.next(themeOf(variable => style.getPropertyValue(variable).trim()));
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
  }
}

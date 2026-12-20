/**
 * Autopilot Widget Component
 *
 * A comprehensive autopilot control widget that supports both Signal K V1 (plugin-based)
 * and V2 (REST API-based) autopilot systems. Provides intuitive controls for autopilot
 * modes, heading adjustments, tacking, and route navigation.
 *
 * Features:
 * - Automatic API version detection (V1/V2)
 * - Dynamic endpoint discovery for V2 systems
 * - Mixed environment support (V2 preferred, V1 fallback)
 * - Comprehensive error handling and user feedback
 * - Promise-based state management for V2 operations
 * - Confirmation dialogs for critical operations (tack, waypoint advance)
 *
 * Supported Autopilot Operations:
 * - Mode switching (auto, wind, route, standby)
 * - Heading adjustments (±1°, ±10°)
 * - Tacking (port/starboard with confirmation)
 * - Waypoint advancement with confirmation
 * - V2-only: Absolute target heading, dodge mode
 *
 * @requires AutopilotApiClientService (V2), SignalkRequestsService (V1), Angular Signals
 */
import { Component, OnInit, OnDestroy, inject, signal, untracked, DestroyRef, computed, input, effect } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { IWidget, IWidgetSvcConfig, IPathArray } from '../../core/interfaces/widgets-interface';
import { SvgAutopilotComponent } from './svg-autopilot/svg-autopilot.component';
import { SignalkRequestsService, skRequest } from '../../core/services/signalk-requests.service';
import { isEqual } from 'lodash-es';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IV1CommandDefinition, V1CommandsMap, TApMode } from '../../core/interfaces/signalk-autopilot-interfaces';
import { AutopilotApiClientService, steeringModes } from '../../core/services/autopilot-api-client.service';
import type { ISkHttpResult } from '../../core/interfaces/signalk-http.interfaces';
import { ITheme } from '../../core/services/app-service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import { WidgetEmbeddedComponent } from '../../widget-kit/layout/widget-embedded/widget-embedded.component';

interface MenuItem {
  label: string;
  action: string;
  current?: boolean;
  isCancel?: boolean;
  disabled?: boolean;
}

// Shared constants for API paths and configuration
const API_PATHS = {
  V1_MODE_PATH: 'self.steering.autopilot.state'
} as const;

const COMMANDS: V1CommandsMap = {
  "auto":    {"path":"self.steering.autopilot.state","value":"auto"},
  "wind":    {"path":"self.steering.autopilot.state","value":"wind"},
  "route":   {"path":"self.steering.autopilot.state","value":"route"},
  "standby": {"path":"self.steering.autopilot.state","value":"standby"},
  "+1":      {"path":"self.steering.autopilot.actions.adjustHeading","value":1},
  "+10":     {"path":"self.steering.autopilot.actions.adjustHeading","value":10},
  "-1":      {"path":"self.steering.autopilot.actions.adjustHeading","value":-1},
  "-10":     {"path":"self.steering.autopilot.actions.adjustHeading","value":-10},
  "tackToPort":   {"path":"self.steering.autopilot.actions.tack","value":"port"},
  "tackToStarboard":   {"path":"self.steering.autopilot.actions.tack","value":"starboard"},
  "advanceWaypoint":   {"path":"self.steering.autopilot.actions.advanceWaypoint","value":"1"},
} as const;

/** V2 keypad commands; any other V2 command is a steering mode offered by the provider. */
const V2_KEY_COMMANDS = new Set(['standby', '+1', '+10', '-1', '-10', 'tackToPort', 'tackToStarboard', 'advanceWaypoint']);

const DEFAULTS = {
  COUNTDOWN_SECONDS: 5,
  ERROR_DISPLAY_DURATION: 6000,
  MESSAGE_DISPLAY_DURATION: 5000
} as const;

const V2_MODE_LABELS: Record<string, string> = {
  auto: 'Auto',
  compass: 'Compass',
  gps: 'GPS',
  wind: 'Wind',
  'true wind': 'True Wind',
  windApparent: 'Apparent Wind',
  windTrue: 'True Wind',
  heading: 'Heading',
  route: 'Route',
  nav: 'Navigation'
} as const;

const KNOWN_MODE_KINDS = new Set<TApMode>(['off-line', 'auto', 'compass', 'gps', 'route', 'nav', 'wind', 'true wind', 'standby']);

/**
 * Maps a provider's mode or state name to the kind of steering KIP draws (keys, target, readout).
 * Providers name their modes freely (`windApparent`, `heading`, `disabled`…).
 *
 * @param name The mode or state the provider reports.
 * @returns The steering kind; unknown heading-hold names count as `auto`.
 * @example apModeKind('windTrue') // 'true wind'
 */
export function apModeKind(name: string | null): TApMode {
  if (!name) return 'off-line';
  const lower = name.toLowerCase();
  if (KNOWN_MODE_KINDS.has(lower as TApMode)) return lower as TApMode;
  if (lower.includes('wind')) return lower.includes('true') ? 'true wind' : 'wind';
  if (lower === 'disabled') return 'standby';
  if (lower.includes('route') || lower.includes('track')) return 'route';
  return 'auto';
}

@Component({
    selector: 'widget-autopilot',
    templateUrl: './widget-autopilot.component.html',
    styleUrls: ['./widget-autopilot.component.scss'],
    imports: [SvgAutopilotComponent, TitleCasePipe, WidgetEmbeddedComponent],
})
export class WidgetAutopilotComponent implements OnInit, OnDestroy {
  // Host2 functional inputs (provided by widget-host2 wrapper)
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Static default config consumed by runtime merge
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    filterSelfPaths: true,
    paths: {
      "autopilotState": {
        description: "Autopilot State",
        path: "self.steering.autopilot.state",
        source: "default",
        pathType: "string",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        convertUnitTo: "",
        sampleTime: 500
      },
      "autopilotMode": {
        description: "Autopilot Mode",
        path: "self.steering.autopilot.mode",
        source: "default",
        pathType: "string",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        convertUnitTo: "",
        sampleTime: 500
      },
      "autopilotEngaged": {
        description: "Autopilot Engaged",
        path: 'self.steering.autopilot.engaged',
        source: 'default',
        pathType: "boolean",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        convertUnitTo: "",
        sampleTime: 500
      },
      "autopilotV2Target": {
        description: "Autopilot API v2 Target",
        path: 'self.steering.autopilot.target',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        sampleTime: 500
      },
      "autopilotTargetHeading": {
        description: "Autopilot Target Magnetic Heading",
        path: 'self.steering.autopilot.target.headingMagnetic',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        sampleTime: 500
      },
      "autopilotTargetWindHeading": {
        description: "Autopilot Target Apparent Wind Angle",
        path: 'self.steering.autopilot.target.windAngleApparent',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        sampleTime: 500
      },
      "rudderAngle": {
        description: "Rudder Angle",
        path: 'self.steering.rudderAngle',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        sampleTime: 500
      },
      "courseXte": {
        description: "Cross Track Error",
        path: "self.navigation.course.calcValues.crossTrackError",
        source: "default",
        pathType: "number",
        isPathConfigurable: false,
        convertUnitTo: "m",
        showPathSkUnitsFilter: true,
        pathRequired: false,
        pathSkUnitsFilter: 'm',
        sampleTime: 500
      },
      "headingMag": {
        description: "Magnetic Heading",
        path: 'self.navigation.headingMagnetic',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        showConvertUnitTo: false,
        sampleTime: 500
      },
      "headingTrue": {
        description: "True Heading",
        path: 'self.navigation.headingTrue',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        showConvertUnitTo: false,
        sampleTime: 500
      },
      "windAngleApparent": {
        description: "Apparent Wind Angle",
        path: 'self.environment.wind.angleApparent',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        showConvertUnitTo: false,
        sampleTime: 500
      },
      "windAngleTrueWater": {
        description: "Wind Angle True Water",
        path: 'self.environment.wind.angleTrueWater',
        source: 'default',
        pathType: "number",
        convertUnitTo: "deg",
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        showConvertUnitTo: false,
        sampleTime: 500
      }
    },
    autopilot : { // Will be set during API detection in widget Options
      invertRudder: true,
      headingDirectionTrue: false,
      courseDirectionTrue: false,
      apiVersion: null,
      instanceId: null,
      pluginId: null,
      modes: null // Default modes for V1
    },
  };

  // Exposed for template access (displayName)
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetDataDirective);

  private readonly _requests = inject(SignalkRequestsService);
  private readonly autopilot = inject(AutopilotApiClientService);
  private readonly _destroyRef = inject(DestroyRef);

  /** V2 device id from the widget options. */
  private instanceId = '';
  /** V2 steering modes read from the provider at start; null until read (the saved list is used meanwhile). */
  private readonly providerModes = signal<string[] | null>(null);
  private loadingProviderModes = false;
  /** Last V2 `mode` and `state` values: the mode shown is `mode`, or `state` when the provider has no modes. */
  private v2Mode: string | null = null;
  private v2State: string | null = null;

  // Autopilot state Management
  protected apState = signal<string | null>(null);
  protected apEngaged = signal<boolean | null>(null);
  /** The mode as the provider names it (shown on the mode key and in the menu). */
  protected apMode = signal<string | null>(null);
  /** The kind of steering, for keys, target and the SVG readout. */
  /** True when the shown mode is the provider's state (no `mode` published). */
  private readonly modeFromState = signal(false);
  protected readonly apKind = computed<TApMode>(() => {
    // A state name says little about engagement (`off`, `idle`…): when the mode comes from it, trust `engaged`.
    if (this.modeFromState() && this.apEngaged() === false) {
      return 'standby';
    }
    return apModeKind(this.apMode());
  });
  protected readonly apModeLabel = computed(() => {
    const mode = this.apMode();
    return mode ? V2_MODE_LABELS[mode] ?? mode : '';
  });
  protected dodgeModeActive = signal<boolean>(false);
  protected autopilotTargetHeading = signal<number | null>(null);
  protected autopilotTargetWindHeading = signal<number | null>(null);
  protected heading = signal<number | null>(null);
  protected crossTrackError = signal<number | null>(null);
  protected windAngleApparent = signal<number | null>(null);
  protected rudder = signal<number | null>(null);

  /** V2 publishes one target; V1 has one per steering kind. */
  private readonly v2Target = signal<number | null>(null);
  protected readonly autopilotTarget = computed<number | null>(() => {
    if (this.autopilotConfig().apiVersion === 'v2') {
      return this.v2Target();
    }
    return (this.apKind() === 'wind' ? this.autopilotTargetWindHeading() : this.autopilotTargetHeading()) ?? null;
  });
  protected readonly autopilotConfig = computed<NonNullable<IWidgetSvcConfig['autopilot']>>(
    () => this.runtime.options()?.autopilot ?? (WidgetAutopilotComponent.DEFAULT_CONFIG.autopilot as NonNullable<IWidgetSvcConfig['autopilot']>)
  );
  protected readonly autopilotApiVersion = computed(() => this.autopilotConfig().apiVersion);
  protected readonly targetPilotHeadingTrue = computed<boolean>(() => this.autopilotConfig().courseDirectionTrue ?? false);
  protected readonly headingDirectionTrue = computed<boolean>(() => this.autopilotConfig().headingDirectionTrue ?? false);
  protected readonly displayApMode = computed<TApMode>(() => this.apKind());

  // Keypad buttons & layout
  protected apGrid = computed(() => this.apMode() ? 'grid' : 'none');
  /** Whether the pilot is steering: V2 reports it; V1 has no engaged path, so any mode but standby. */
  protected readonly isEngaged = computed<boolean>(() => {
    if (this.autopilotConfig().apiVersion === 'v2') return this.apEngaged() === true;
    const kind = this.apKind();
    return kind !== 'standby' && kind !== 'off-line';
  });
  /** V2 engages and disengages with this key, so its label follows the button style; V1 only disengages. */
  protected readonly standbyButtonLabel = computed(() =>
    this.autopilotConfig().apiVersion === 'v2' && !this.isEngaged() ? 'Engage' : 'Disengage');
  protected readonly apEngageBtnDisabled = computed(() => {
    const state = this.apState();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const engaged = this.apEngaged();
    const apiVersion = this.runtime.options()?.autopilot?.apiVersion;

    if (!apiVersion) return true;

    if (apiVersion === "v1") {
      return (state && ['standby', 'off-line'].includes(state)) ? true : false;
    }

    if (apiVersion === "v2") {
      return false;
    }
    return true;
  });
  protected readonly apBtnDisabled = computed(() => {
    const engaged = this.apEngaged();
    const apiVersion = this.runtime.options()?.autopilot?.apiVersion;

    if (apiVersion === "v1") {
      return this.apKind() === 'standby';
    }
    if ( engaged ) {
      return false;
    }
    return true;
  });
  protected readonly adjustHdgBtnVisibility = computed(() =>
    ['auto', 'compass', 'gps', 'wind', 'true wind', 'standby'].includes(this.apKind()));
  protected readonly tackBtnVisibility = computed(() =>
    ['auto', 'compass', 'gps', 'wind', 'true wind', 'standby'].includes(this.apKind()));
  protected readonly routeBtnVisibility = computed(() => {
    const kind = this.apKind();
    return kind === 'route' || kind === 'nav';
  });

  // Widget messaging countdown
  protected countdownOverlayVisibility = signal<string>('hidden');
  protected countdownOverlayText = signal<string>('');
  protected msgOverlayVisibility = signal<string>('hidden');
  protected msgOverlayText = signal<string>('');
  protected errorOverlayVisibility = signal<string>('hidden');
  protected errorOverlayText = signal<string>('');
  private handleCountDownCounterTimeout: ReturnType<typeof setTimeout> | undefined = undefined;
  private handleConfirmActionTimeout: ReturnType<typeof setTimeout> | undefined = undefined;
  private handleDisplayErrorTimeout: ReturnType<typeof setTimeout> | undefined = undefined;
  private handleMessageTimeout: ReturnType<typeof setTimeout> | undefined = undefined;
  private isPersistentError = false; // Track if current error should persist
  protected countDownValue = -1;
  private actionToBeConfirmed = "";

  // Mode Menu
  protected menuItems = computed<MenuItem[]>(() => {
    const mode = this.apMode();
    // Tracked: the provider's modes arrive after start and replace the saved list.
    this.providerModes();
    const apiVersion = this.runtime.options()?.autopilot?.apiVersion;
    let menuItems: MenuItem[] = [];

    untracked(() => {
      if (apiVersion === 'v2') {
        const allAPModes: MenuItem[] = [
          ...this.autopilotModes().map(action => ({
            label: V2_MODE_LABELS[action] ?? action,
            action
          })),
          { label: 'Close', action: 'cancel', isCancel: true }
        ];
        menuItems = this.parseMenuItems(allAPModes, mode);
      } else if (apiVersion === 'v1') {
        const allAPModes: MenuItem[] = [
          { label: 'Auto', action: 'auto' },
          { label: 'Wind', action: 'wind' },
          { label: 'Route', action: 'route' },
          { label: 'Close', action: 'cancel', isCancel: true }
        ];
        menuItems = this.parseMenuItems(allAPModes, mode);
      }
    });
    return menuItems;
  });
  protected menuOpen = signal<boolean>(false);
  protected readonly itemHeight = 60;
  protected readonly padding = 20;

  // Integrated widget properties
  private embedWidgetColor = 'contrast';
  protected nextWptProperties = signal<IWidget>({
    type: "widget-position",
    uuid: "db473695-42b1-4435-9d3d-ac2f27bf9665",
    config: {
      displayName: "Next WPT",
      filterSelfPaths: true,
      paths: {
        "longPath": {
          description: "Longitude",
          path: "self.navigation.courseGreatCircle.nextPoint.position.longitude",
          source: "default",
          pathType: "number",
          isPathConfigurable: true,
          convertUnitTo: "longitudeMin",
          showPathSkUnitsFilter: true,
          pathSkUnitsFilter: null,
          sampleTime: 500
        },
        "latPath": {
          description: "Latitude",
          path: "self.navigation.courseGreatCircle.nextPoint.position.latitude",
          source: "default",
          pathType: "number",
          isPathConfigurable: true,
          convertUnitTo: "latitudeMin",
          showPathSkUnitsFilter: true,
          pathSkUnitsFilter: null,
          sampleTime: 500
        }
      },
      color: this.embedWidgetColor
    }
  }, {equal: isEqual});
  protected ttwProperties = signal<IWidget>({
    type: "widget-numeric",
    uuid: "ee022f2f-ee23-41a7-b0b1-0928dc28864d",
    config: {
      displayName: "TTWpt",
      filterSelfPaths: true,
      paths: {
        numericPath: {
          description: "Time To Waypoint",
          path: "self.navigation.course.calcValues.timeToGo",
          source: "default",
          pathType: "number",
          isPathConfigurable: true,
          convertUnitTo: "D HH:MM:SS",
          showPathSkUnitsFilter: true,
          pathSkUnitsFilter: null,
          sampleTime: 500
        }
      },
      showMax: false,
      showMin: false,
      numDecimal: 1,
      numInt: 1,
      showMiniChart: false,
      color: this.embedWidgetColor,
      ignoreZones: false
    }
  }, {equal: isEqual});
  protected etaProperties = signal<IWidget>({
    type: "widget-datetime",
    uuid: "544ca35d-18bf-4a90-9aa8-b12312e3fc60",
    config: {
      displayName: "ETA",
      filterSelfPaths: true,
      paths: {
        gaugePath: {
          description: "Estimated Time Of Arrival Date",
          path: "self.navigation.course.calcValues.estimatedTimeOfArrival",
          source: "default",
          pathType: "Date",
          isPathConfigurable: true,
          sampleTime: 500
        }
      },
      dateFormat: "EEE HH:mm",
      dateTimezone: "System Timezone -",
      color: this.embedWidgetColor
    }
  }, {equal: isEqual});
  protected dtwProperties = signal<IWidget>({
    type : "widget-numeric",
    uuid : "ee02ef2f-ee23-41a7-b0b1-0928dc28864d",
    config : {
      displayName  : "DTWpt",
      filterSelfPaths  : true,
      paths  : {
        numericPath  : {
          description  : "Distance To Waypoint",
          path  : "self.navigation.course.calcValues.distance",
          source  : "default",
          pathType  : "number",
          isPathConfigurable  : true,
          convertUnitTo  : "nm",
          showPathSkUnitsFilter  : true,
          pathSkUnitsFilter  : null,
          sampleTime  : 500
        }
      },
      showMax  : false,
      showMin  : false,
      numDecimal  : 1,
      numInt  : 1,
      showMiniChart: false,
      color  : this.embedWidgetColor,
      ignoreZones  : false
    }
  }, {equal: isEqual});
  protected xteProperties = signal<IWidget>({
    type: "widget-numeric",
    uuid: "9234856b-7573-4154-a44f-3baf7c6f119c",
    config: {
      displayName: "XTE",
      filterSelfPaths: true,
      paths: {
        numericPath: {
          description: "Cross Track Error",
          path: "self.navigation.course.calcValues.crossTrackError",
          source: "default",
          pathType: "number",
          isPathConfigurable: true,
          convertUnitTo: "m",
          showPathSkUnitsFilter: true,
          pathSkUnitsFilter: null,
          sampleTime: 500
        }
      },
      showMax: false,
      showMin: false,
      numDecimal: 1,
      numInt: 1,
      showMiniChart: false,
      color: this.embedWidgetColor,
      ignoreZones: false
    }
  }, {equal: isEqual});

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      if (!cfg) return;
      untracked(() => {
        // Clear any error or message overlays
        this.isPersistentError = false;
        this.errorOverlayVisibility.set("hidden");
        this.errorOverlayText.set("");
        this.apEngaged.set(null);

        this.startWidget();
      });
    });
  }

  ngOnInit() {
    this.startWidget();
  }

  protected startWidget(): void {
    const err: skRequest = {
      statusCode: 500,
      statusCodeDescription: 'Autopilot widget not configured',
      requestId: '',
      state: ''
    };

    const autopilot = this.autopilotConfig();
    const apiVersion = autopilot.apiVersion;
    const instanceId = autopilot.instanceId;
    const pluginId = autopilot.pluginId;

    // Helper for persistent error state
    const setPersistentError = (message: string) => {
      console.error(`[Autopilot Widget] ${message}`);
      this.displayApError(err);
      this.isPersistentError = true;
      this.apMode.set('off-line');
      this.apState.set('off-line');
      this.apEngaged.set(false);
    };

    if (!apiVersion) {
      setPersistentError('Not configured with autopilot API version, skipping initialization');
      return;
    }

    if (apiVersion === 'v2') {
      if (!instanceId) {
        setPersistentError('No autopilot instance ID configured for V2 API, skipping initialization');
        return;
      }
      if (!pluginId) {
        setPersistentError('No autopilot plugin ID configured for V2 API, skipping initialization');
        return;
      }
      this.instanceId = instanceId;
      this.providerModes.set(null);
      void this.loadProviderModes(instanceId);
      this.startV2Subscriptions();
      return;
    }

    if (apiVersion === 'v1') {
      this.startV1Subscriptions();
      return;
    }

    // Unknown API version
    setPersistentError(`Unknown autopilot API version: ${apiVersion}`);
  }

  /** Reads the provider's steering modes: they can differ from the list saved in the widget options. */
  private async loadProviderModes(instanceId: string): Promise<void> {
    if (this.loadingProviderModes) return;
    this.loadingProviderModes = true;
    const info = await this.autopilot.getInfo(instanceId);
    this.loadingProviderModes = false;
    if (info.ok && instanceId === this.instanceId) {
      this.providerModes.set(steeringModes(info.data));
    }
  }

  private autopilotModes(): string[] {
    const fromProvider = this.providerModes();
    if (fromProvider && fromProvider.length > 0) {
      return fromProvider;
    }
    const modes = this.runtime.options()?.autopilot?.modes;

    if (Array.isArray(modes)) {
      return modes;
    }

    if (typeof modes === 'string') {
      return modes.split(',').map(mode => mode.trim()).filter(mode => mode.length > 0);
    }

    return [];
  }

  private startV2Subscriptions(): void {
    this.v2Mode = null;
    this.v2State = null;
    this.streams.observe('autopilotState', newValue => {
      const state = newValue.data?.value || null;
      const stateChanged = state !== this.v2State;
      this.v2State = state;
      this.apState.set(this.v2State ?? 'off-line');
      this.updateV2Mode(stateChanged);
    });
    this.streams.observe('autopilotMode', newValue => {
      this.v2Mode = newValue.data?.value || null;
      this.updateV2Mode();
    });
    this.streams.observe('autopilotEngaged', newValue => {
      if (newValue.data?.value != null) {
        this.apEngaged.set(newValue.data.value as boolean);
      } else {
        this.apEngaged.set(false);
        console.warn('[Autopilot Widget] Autopilot engaged is null or not available');
      }
    });
    this.streams.observe('autopilotV2Target', newValue => {
      if (newValue.data?.value != null) {
        this.v2Target.set(newValue.data.value);
      } else {
        this.v2Target.set(null);
        console.warn('[Autopilot Widget] Autopilot V2 target is null or not available');
      }
    });

    this.startDataSubscription();
  }

  /** `mode` is optional in the V2 API: providers without modes (Raymarine, B&G) steer by state, as V1 does. */
  private updateV2Mode(stateChanged = false): void {
    this.modeFromState.set(this.v2Mode === null && this.v2State !== null);
    this.apMode.set(this.v2Mode ?? this.v2State ?? 'off-line');
    if (stateChanged && this.providerModes() === null && this.v2State !== null) {
      // The provider is reporting now: read its modes if the read at start failed.
      void this.loadProviderModes(this.instanceId);
    }
  }

  private startV1Subscriptions(): void {
    // For V1, we use this single legacy path
    const cfg = this.runtime.options();
    if (cfg?.paths) {
      const paths = cfg.paths as IPathArray | undefined;
      if (paths?.['autopilotMode']) {
        paths['autopilotMode'].path = API_PATHS.V1_MODE_PATH;
      }
    }
    this.streams.observe('autopilotMode', newValue => {
      if (newValue.data?.value) {
        this.apMode.set(newValue.data.value);
      } else {
        this.apMode.set('off-line');
        console.warn('[Autopilot Widget] Autopilot V1 mode state is null or not available');
      }
    });
    this.streams.observe('autopilotTargetHeading', newValue => this.autopilotTargetHeading.set(newValue.data.value != null ? newValue.data.value : 0));
    this.streams.observe('autopilotTargetWindHeading', newValue => this.autopilotTargetWindHeading.set(newValue.data.value != null ? newValue.data.value : 0));

    this.startDataSubscription();

    // Subscribe to V1 autopilot PUT state changes
    this.subscribePutResponse();
    // Not used in V1, but needed for UI state management
    this.apState.set(null);
  }

  private startDataSubscription(): void {
    this.streams.observe('courseXte', newValue => this.crossTrackError.set(newValue.data.value != null ? newValue.data.value : 0));
    this.streams.observe('rudderAngle', newValue => {
        if (newValue.data.value === null) {
          this.rudder.set(null);
        } else {
          this.rudder.set(this.runtime.options()?.autopilot?.invertRudder ? -newValue.data.value : newValue.data.value);
        }
      }
    );

    if (this.runtime.options()?.autopilot?.headingDirectionTrue) {
      this.streams.observe('headingTrue', newValue => this.heading.set(newValue.data.value != null ? newValue.data.value : 0));
    } else {
      this.streams.observe('headingMag', newValue => this.heading.set(newValue.data.value != null ? newValue.data.value : 0));
    }

    this.streams.observe('windAngleApparent', newValue => this.windAngleApparent.set(newValue.data.value != null ? newValue.data.value : 0));
  }

  private subscribePutResponse(): void {
    this._requests.subscribeRequest().pipe(takeUntilDestroyed(this._destroyRef)).subscribe(requestResult => {
      if (requestResult.widgetUUID == this.id()) {
        this.commandReceived(requestResult);
      }
    });
  }

  protected async buildAndSendCommand(cmd: string): Promise<void> {
    const isV2 = this.runtime.options()?.autopilot?.apiVersion === 'v2';
    const cmdAction = COMMANDS[cmd];
    if (!isV2 && typeof cmdAction === 'undefined') {
      alert('Unknown Autopilot command: ' + cmd);
      return;
    }
    if ((this.actionToBeConfirmed !== '') && (this.actionToBeConfirmed !== cmd)) {
      this.clearConfirmCmd();
    }
    if (((cmd === 'tackToPort') || (cmd === 'tackToStarboard')) && (this.actionToBeConfirmed === '')) {
      this.confirmTack(cmd);
      return;
    }
    if (cmd === 'route' && this.routeBtnVisibility() && (this.actionToBeConfirmed === '')) {
      this.confirmAdvanceWaypoint(cmd);
      return;
    }
    if (this.actionToBeConfirmed === cmd) {
      this.clearConfirmCmd();
      if ((cmd === 'tackToPort') || (cmd === 'tackToStarboard')) {
        const direction = cmd === 'tackToPort' ? 'port' : 'starboard';
        await this.performTackOrGybe('tack', direction);
      }
      if (cmd === 'route' && this.routeBtnVisibility()) {
        await this.routeCommand('advanceWaypoint', COMMANDS['advanceWaypoint']);
      }
      return;
    }
    await this.routeCommand(cmd, cmdAction);
  }

  private async routeCommand(cmd: string, cmdAction: IV1CommandDefinition | undefined): Promise<void> {
    const apiVersion = this.runtime.options()?.autopilot?.apiVersion;
    if (apiVersion === 'v2') {
      await this.sendV2Command(cmd);
    } else if (apiVersion === 'v1' && cmdAction) {
      this.sendV1Command(cmdAction);
    } else {
      console.error('[Autopilot Widget] Unsupported basic command:', cmd);
      this.displayApError({
        statusCode: 400,
        statusCodeDescription: 'Unsupported Command',
        message: `Command '${cmd}' is not supported in the current API version`,
        widgetUUID: this.id()
      } as skRequest);
    }
  }

  private sendV1Command(cmdAction: IV1CommandDefinition): void {
    this._requests.putRequest(cmdAction["path"], cmdAction["value"], this.id());
    console.log("AP Action:\n" + JSON.stringify(cmdAction));
  }

  /**
   * Sends a V2 keypad command or steering mode through `AutopilotApiClientService`.
   * The ±1/±10 keys move the target, or the dodge offset while dodging.
   *
   * @param cmd A keypad command (`standby`, `+1`, `advanceWaypoint`…) or a mode the provider offers.
   */
  private async sendV2Command(cmd: string): Promise<void> {
    const id = this.instanceId;
    const step = ({ '+1': 1, '+10': 10, '-1': -1, '-10': -10 } as Record<string, number>)[cmd];

    if (step !== undefined) {
      await this.runV2(cmd, this.dodgeModeActive() ? this.autopilot.adjustDodge(id, step) : this.autopilot.adjustTarget(id, step));
    } else if (cmd === 'standby') {
      await this.runV2(cmd, this.apEngaged() ? this.autopilot.disengage(id) : this.autopilot.engage(id));
    } else if (cmd === 'advanceWaypoint') {
      await this.runV2(cmd, this.autopilot.advanceWaypoint());
    } else if (!V2_KEY_COMMANDS.has(cmd)) {
      // The provider decides: selectMode() refuses a mode it does not offer, with a message.
      await this.runV2(cmd, this.autopilot.selectMode(id, cmd));
    } else {
      this.displayApError({
        statusCode: 400,
        statusCodeDescription: 'Unknown Command',
        message: `V2 command '${cmd}' is not supported`,
        widgetUUID: this.id()
      } as skRequest);
    }
  }

  /** Waits for a V2 request and shows the provider's message when it fails. */
  private async runV2(cmd: string, request: Promise<ISkHttpResult<unknown>>): Promise<boolean> {
    const result = await request;
    if (!result.ok) {
      this.displayApError({
        statusCode: result.error.statusCode ?? 0,
        statusCodeDescription: `${cmd} failed`,
        message: result.error.message,
        widgetUUID: this.id()
      } as skRequest);
    }
    return result.ok;
  }

  private async performTackOrGybe(operation: 'tack' | 'gybe', direction: 'port' | 'starboard'): Promise<void> {
    if (this.runtime.options()?.autopilot?.apiVersion === 'v2') {
      const request = operation === 'tack'
        ? this.autopilot.tack(this.instanceId, direction)
        : this.autopilot.gybe(this.instanceId, direction);
      await this.runV2(operation, request);
    } else {
      // Fall back to V1
      if (operation !== 'tack') return;
      const cmdAction = COMMANDS[direction === 'port' ? 'tackToPort' : 'tackToStarboard'];
      this._requests.putRequest(cmdAction.path, cmdAction.value, this.id());
    }
  }

  // V2 Absolute Target Method (class only - no UI yet)
  protected setAbsoluteTarget(heading: number): void {
    if (this.runtime.options()?.autopilot?.apiVersion === 'v2') {
      this.runV2('target', this.autopilot.setTarget(this.instanceId, heading));
    } else {
      console.error('[Autopilot Widget] Absolute target only available in V2 API');
    }
  }

  // V2 Dodge Method (class only - no UI yet)
  protected async toggleDodge(): Promise<void> {
    if (this.runtime.options()?.autopilot?.apiVersion === 'v2') {
      const active = this.dodgeModeActive();
      const request = active ? this.autopilot.stopDodge(this.instanceId) : this.autopilot.startDodge(this.instanceId);
      if (await this.runV2('dodge', request)) {
        this.dodgeModeActive.set(!active);
      }
    } else {
      console.warn('[Autopilot Widget] Dodge mode only available in V2 API');
      this.displayApError({
        statusCode: 400,
        statusCodeDescription: 'V2 API Required',
        message: 'Dodge mode only available in V2 API',
        widgetUUID: this.id()
      } as skRequest);
    }
  }

  private commandReceived(cmdResult: skRequest): void {
    if (cmdResult.statusCode != 200){
      this.displayApError(cmdResult);
    } else {
      // console.log("AP Received: \n" + JSON.stringify(cmdResult));
    }
  }

  private confirmAdvanceWaypoint(cmd: string): void {
    const message = "Repeat key [Adv Wpt] to confirm";
    this.startConfirmCmd(cmd, message);
  }

  private confirmTack(cmd: string): void {
    let direction = "";
    if (cmd === "tackToPort") {
      direction = "Port";
      this.actionToBeConfirmed = cmd;
    } else if (cmd === "tackToStarboard") {
      direction = "Starboard";
      this.actionToBeConfirmed = cmd;
    } else {
      this.actionToBeConfirmed = "";
      return;
    }

    const message = `Repeat [Tack ${direction}] key to confirm`;
    this.startConfirmCmd(cmd, message);
  }

  private startConfirmCmd(cmd: string, message: string): void {
    this.countDownValue = DEFAULTS.COUNTDOWN_SECONDS;
    this.actionToBeConfirmed = cmd;

    this.countdownOverlayText.set(message);
    this.countdownOverlayVisibility.set("visible");

    this.updateCountDownCounter(message);

    clearTimeout(this.handleConfirmActionTimeout);

    this.handleConfirmActionTimeout = setTimeout(() => {
      this.countdownOverlayVisibility.set("hidden");
      this.countdownOverlayText.set("");
      this.actionToBeConfirmed = "";
    }, DEFAULTS.MESSAGE_DISPLAY_DURATION);
  }

  private clearConfirmCmd(): void {
    if (this.handleConfirmActionTimeout !== undefined) {
      clearTimeout(this.handleConfirmActionTimeout);
    }
    if (this.handleCountDownCounterTimeout !== undefined) {
      clearTimeout(this.handleCountDownCounterTimeout);
    }
    this.countDownValue = -1;
    this.countdownOverlayVisibility.set("hidden");
    this.countdownOverlayText.set("");
    this.actionToBeConfirmed = '';
  }

  private updateCountDownCounter(message: string): void {
    if (this.countDownValue > 0) {
      if (this.handleCountDownCounterTimeout !== undefined) {
        clearTimeout(this.handleCountDownCounterTimeout);
      }
      this.countdownOverlayText.set(message);
      this.countDownValue -= 1;
      this.handleCountDownCounterTimeout = setTimeout(() => {
        this.updateCountDownCounter(message);
      }, 1000);
    } else {
      this.countDownValue = -1;
      if (this.handleCountDownCounterTimeout !== undefined) {
        clearTimeout(this.handleCountDownCounterTimeout);
      }
    }
  }

  private displayApError(cmdResult: skRequest): void {
    // Don't override persistent offline errors with temporary command errors
    if (this.isPersistentError) {
      console.warn('[Autopilot Widget] Skipping temporary error display - persistent error active:', cmdResult.statusCodeDescription);
      return;
    }

    let errMsg = cmdResult.statusCode + " - " + cmdResult.statusCodeDescription + ".";
    if (cmdResult.message){
      errMsg = errMsg + "Server Message: " + cmdResult.message + ".";
    }
    this.errorOverlayText.set(errMsg);
    this.errorOverlayVisibility.set("visible");

    if (this.handleDisplayErrorTimeout !== undefined) {
      clearTimeout(this.handleDisplayErrorTimeout);
    }
    this.handleDisplayErrorTimeout = setTimeout(() => {
      // Only hide if it's not a persistent error
      if (!this.isPersistentError) {
        this.errorOverlayVisibility.set("hidden");
        this.errorOverlayText.set("");
      }
    }, DEFAULTS.ERROR_DISPLAY_DURATION);
  }

  protected toggleMenu(): void {
    if (!this.menuOpen() && this.autopilotConfig().apiVersion === 'v2' && this.providerModes() === null) {
      void this.loadProviderModes(this.instanceId);
    }
    this.menuOpen.set(!this.menuOpen());
  }

  protected onMenuItemClick(action: string): void {
    if (action === 'cancel') {
      this.toggleMenu();
      return;
    }
    this.buildAndSendCommand(action);
    this.menuOpen.set(false);
  }

  private parseMenuItems(menuItems: MenuItem[], mode: string | null): MenuItem[] {
    // Set enabled/disabled state for each mode menu item based
    const apiVersion = this.runtime.options()?.autopilot?.apiVersion;
    const parsedMenuItems = menuItems.map(item => {
      if (item.isCancel) return { ...item, current: false, disabled: false };

      let enabled = false;
      if (apiVersion === 'v1') {
        switch (mode) {
          case 'standby':
            enabled = (item.action === 'auto' || item.action === 'wind');
            break;
          case 'auto':
            enabled = (item.action === 'wind' || item.action === 'route');
            break;
          case 'wind':
            enabled = (item.action === 'auto');
            break;
          case 'route':
            enabled = (item.action === 'auto');
            break;
          default:
            enabled = false;
        }
      } else if (apiVersion === 'v2') {
        // For V2, check if the action is in the capabilities
        enabled = this.autopilotModes().includes(item.action);
      }
      return {
        ...item,
        current: item.action === mode,
        disabled: !enabled
      };
    });
    return parsedMenuItems;
  }

  ngOnDestroy() {
    // Clear any pending timeouts
    if (this.handleCountDownCounterTimeout !== undefined) {
      clearTimeout(this.handleCountDownCounterTimeout);
    }
    if (this.handleConfirmActionTimeout !== undefined) {
      clearTimeout(this.handleConfirmActionTimeout);
    }
    if (this.handleDisplayErrorTimeout !== undefined) {
      clearTimeout(this.handleDisplayErrorTimeout);
    }
    if (this.handleMessageTimeout !== undefined) {
      clearTimeout(this.handleMessageTimeout);
    }
  }
}

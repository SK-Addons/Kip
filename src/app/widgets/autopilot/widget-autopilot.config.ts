import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export interface IAutopilotConfig {
  /** Set rudder angle inversion */
  invertRudder: boolean;
  /** Set bearing direction type is Magnetic or True */
  courseDirectionTrue: boolean,
  /** Set heading direction type is Magnetic or True */
  headingDirectionTrue: boolean,
  /** Set API version of the autopilot. v1 only supports Signal K autopilot plugin (also known as Raymarine autopilot) */
  apiVersion: "v1" | "v2" | null,
  /** The autopilot provider supports multiple autopilot
   * operating simultaneously. Set the autopilot instance ID to control
   * ('_default', 'pypilot-1', 'pypilot-2', 'raymarine-1', etc.). Use
   * default to control the primary instance selected by the provider -
   * see API for details.
   *
   * V2 only property. In V1 mode, this property is ignored */
  instanceId: string | null,
  /** Set autopilot plugin ID  ('pypilot-autopilot-provider', 'autopilot', etc.). autopilot is the v1 Signal K autopilot plugin ID. */
  pluginId: string | null,
  /** Set autopilot supported operational modes. This is defined by each autopilot plugin */
  modes: string[] | string | null,
}

export const DEFAULT_CONFIG = {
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
  autopilot: { // Will be set during API detection in widget Options
    invertRudder: true,
    headingDirectionTrue: false,
    courseDirectionTrue: false,
    apiVersion: null,
    instanceId: null,
    pluginId: null,
    modes: null // Default modes for V1
  } as IAutopilotConfig,
} satisfies WidgetConfig;

export type AutopilotConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<AutopilotConfig> = [
  { kind: 'own', key: 'autopilot', wide: true, load: () => import('./autopilot-option/autopilot-option.component').then(m => m.AUTOPILOT) },
  { kind: 'toggle', key: 'autopilot.headingDirectionTrue', label: 'Display True Heading', wide: true },
  { kind: 'toggle', key: 'autopilot.invertRudder', label: 'Invert Rudder Angle Indicator', wide: true }
];

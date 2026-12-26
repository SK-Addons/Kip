import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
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
  filterSelfPaths: true,
  paths: {
    headingMag: { path: 'self.navigation.headingMagnetic', source: 'default', sampleTime: 500 },
    headingTrue: { path: 'self.navigation.headingTrue', source: 'default', sampleTime: 500 },
    windAngleApparent: { path: 'self.environment.wind.angleApparent', source: 'default', sampleTime: 500 },
    windAngleTrueWater: { path: 'self.environment.wind.angleTrueWater', source: 'default', sampleTime: 500 }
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

export type AutopilotConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  autopilotState: {
    description: 'Autopilot State',
    pathType: 'string',
    path: 'self.steering.autopilot.state',
    source: 'default',
    sampleTime: 500
  },
  autopilotMode: {
    description: 'Autopilot Mode',
    pathType: 'string',
    path: 'self.steering.autopilot.mode',
    source: 'default',
    sampleTime: 500
  },
  autopilotEngaged: {
    description: 'Autopilot Engaged',
    pathType: 'boolean',
    path: 'self.steering.autopilot.engaged',
    source: 'default',
    sampleTime: 500
  },
  autopilotV2Target: {
    description: 'Autopilot API v2 Target',
    pathType: 'number',
    path: 'self.steering.autopilot.target',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  autopilotTargetHeading: {
    description: 'Autopilot Target Magnetic Heading',
    pathType: 'number',
    path: 'self.steering.autopilot.target.headingMagnetic',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  autopilotTargetWindHeading: {
    description: 'Autopilot Target Apparent Wind Angle',
    pathType: 'number',
    path: 'self.steering.autopilot.target.windAngleApparent',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  rudderAngle: {
    description: 'Rudder Angle',
    pathType: 'number',
    path: 'self.steering.rudderAngle',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  courseXte: {
    description: 'Cross Track Error',
    pathType: 'number',
    path: 'self.navigation.course.calcValues.crossTrackError',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'm'
  },
  headingMag: {
    description: 'Magnetic Heading',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  headingTrue: {
    description: 'True Heading',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  windAngleApparent: {
    description: 'Apparent Wind Angle',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  windAngleTrueWater: {
    description: 'Wind Angle True Water',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<AutopilotConfig> = [
  { kind: 'group', label: 'Autopilot', options: [{ kind: 'own', key: 'autopilot', load: () => import('./autopilot-option/autopilot-option.component').then(m => m.AUTOPILOT) }] },
  {
    kind: 'group', label: 'Indicators', options: [
      { kind: 'toggle', key: 'autopilot.headingDirectionTrue', label: 'Display True Heading', wide: true },
      { kind: 'toggle', key: 'autopilot.invertRudder', label: 'Invert Rudder Angle Indicator', wide: true }
    ]
  }
];

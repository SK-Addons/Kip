import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: false,
  filterSelfPaths: true,
  paths: {
    headingPath: {
      description: 'True Heading',
      path: 'self.navigation.headingTrue',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      showConvertUnitTo: false,
      sampleTime: 1000
    },
    appWindAngle: {
      description: 'Apparent Wind Angle',
      path: 'self.environment.wind.angleApparent',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      showConvertUnitTo: false,
      sampleTime: 1000
    },
    appWindSpeed: {
      description: 'Apparent Wind Speed',
      path: 'self.environment.wind.speedApparent',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'm/s',
      convertUnitTo: 'knots',
      sampleTime: 1000
    },
    trueWindAngle: {
      description: 'True Wind Angle',
      path: 'self.environment.wind.angleTrueWater',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      showConvertUnitTo: false,
      sampleTime: 1000
    },
    trueWindSpeed: {
      description: 'True Wind Speed',
      path: 'self.environment.wind.speedTrue',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'm/s',
      convertUnitTo: 'knots',
      sampleTime: 1000
    },
    courseOverGround: {
      description: 'True Course Over Ground',
      path: 'self.navigation.courseOverGroundTrue',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      showConvertUnitTo: false,
      convertUnitTo: 'deg',
      sampleTime: 1000
    },
    nextWaypointBearing: {
      description: 'Next Waypoint True Bearing',
      path: 'self.navigation.course.calcValues.bearingTrue',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: false,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      showConvertUnitTo: false,
      sampleTime: 1000
    },
    set: {
      description: 'True Drift Set',
      path: 'self.environment.current.setTrue',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      showConvertUnitTo: false,
      sampleTime: 1000
    },
    drift: {
      description: 'Drift Speed Impact',
      path: 'self.environment.current.drift',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'm/s',
      convertUnitTo: 'knots',
      sampleTime: 1000
    },
    depthPath: {
      description: 'Depth',
      path: 'self.environment.depth.belowTransducer',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'm',
      convertUnitTo: 'm',
      sampleTime: 1000
    },
    speedPath: {
      description: 'Boat Speed (STW or SOG)',
      path: 'self.navigation.speedThroughWater',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      pathRequired: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'm/s',
      convertUnitTo: 'knots',
      sampleTime: 1000
    }
  },
  compassModeEnabled: true,
  windSectorEnable: true,
  windSectorWindowSeconds: 5,
  laylineEnable: true,
  laylineAngle: 40,
  waypointEnable: true,
  courseOverGroundEnable: true,
  driftEnable: true,
  awsEnable: true,
  twsEnable: true,
  depthEnable: true,
  speedEnable: true,
  twaEnable: true
} satisfies WidgetConfig;

export type WindsteerConfig = ConfigOf<typeof DEFAULT_CONFIG>;

/** The markers that turn with the compass card. */
const inCompassMode = (config: WindsteerConfig): boolean => config.compassModeEnabled === true;

export const OPTIONS: WidgetOptions<WindsteerConfig> = [
  {
    kind: 'group', label: 'Wind Guides', options: [
      { kind: 'toggle', key: 'laylineEnable', label: 'Close-hauled Lines' },
      { kind: 'number', key: 'laylineAngle', label: 'Optimal Close-hauled Angle', placeholder: 'Select angle...', min: 10, max: 90 },
      { kind: 'toggle', key: 'windSectorEnable', label: 'Wind Sectors' },
      { kind: 'number', key: 'windSectorWindowSeconds', label: 'Sector Duration (sec)', placeholder: 'Select or enter duration...', min: 1, max: 90 },
      { kind: 'toggle', key: 'twaEnable', label: 'True Wind Angle Indicator', wide: true }
    ]
  },
  {
    kind: 'group', label: 'Compass Markers', options: [
      { kind: 'toggle', key: 'compassModeEnabled', label: 'Enable Advanced Compass Mode', wide: true },
      { kind: 'hint', text: 'The markers below need Advanced Compass Mode.' },
      { kind: 'toggle', key: 'courseOverGroundEnable', label: 'Course Over Ground', enabledWhen: inCompassMode },
      { kind: 'toggle', key: 'waypointEnable', label: 'Next Waypoint', enabledWhen: inCompassMode },
      { kind: 'toggle', key: 'driftEnable', label: 'Drift', enabledWhen: inCompassMode, wide: true }
    ]
  },
  {
    kind: 'group', label: 'Corner Readouts', options: [
      { kind: 'toggle', key: 'awsEnable', label: 'Apparent Wind Speed (top left)' },
      { kind: 'toggle', key: 'twsEnable', label: 'True Wind Speed (top right)' },
      { kind: 'toggle', key: 'speedEnable', label: 'Boat Speed (bottom left)' },
      { kind: 'toggle', key: 'depthEnable', label: 'Depth (bottom right)' }
    ]
  }
];

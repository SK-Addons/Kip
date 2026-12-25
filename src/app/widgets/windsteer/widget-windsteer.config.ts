import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  filterSelfPaths: true,
  paths: {
    headingPath: { path: 'self.navigation.headingTrue', source: 'default', sampleTime: 1000 },
    appWindAngle: { path: 'self.environment.wind.angleApparent', source: 'default', sampleTime: 1000 },
    appWindSpeed: { path: 'self.environment.wind.speedApparent', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' },
    trueWindAngle: { path: 'self.environment.wind.angleTrueWater', source: 'default', sampleTime: 1000 },
    trueWindSpeed: { path: 'self.environment.wind.speedTrue', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' },
    courseOverGround: { path: 'self.navigation.courseOverGroundTrue', source: 'default', sampleTime: 1000 },
    set: { path: 'self.environment.current.setTrue', source: 'default', sampleTime: 1000 },
    drift: { path: 'self.environment.current.drift', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' },
    depthPath: { path: 'self.environment.depth.belowTransducer', source: 'default', sampleTime: 1000, convertUnitTo: 'm' },
    speedPath: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' }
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

export const PATHS = {
  headingPath: {
    description: 'True Heading',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  appWindAngle: {
    description: 'Apparent Wind Angle',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  appWindSpeed: { description: 'Apparent Wind Speed', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  trueWindAngle: {
    description: 'True Wind Angle',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  trueWindSpeed: { description: 'True Wind Speed', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  courseOverGround: {
    description: 'True Course Over Ground',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  nextWaypointBearing: {
    description: 'Next Waypoint True Bearing',
    pathType: 'number',
    path: 'self.navigation.course.calcValues.bearingTrue',
    source: 'default',
    sampleTime: 1000,
    convertUnitTo: 'deg'
  },
  set: {
    description: 'True Drift Set',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad'
  },
  drift: { description: 'Drift Speed Impact', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  depthPath: { description: 'Depth', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm' },
  speedPath: { description: 'Boat Speed (STW or SOG)', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' }
} satisfies WidgetPaths;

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

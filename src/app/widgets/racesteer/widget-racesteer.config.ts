import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  filterSelfPaths: true,
  paths: {
    headingPath: { path: 'self.navigation.headingTrue', source: 'default', sampleTime: 500, convertUnitTo: 'deg' },
    boatSpeed: { path: 'self.performance.boatSpeedDamped', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
    appWindAngle: { path: 'self.environment.wind.angleApparent', source: 'default', sampleTime: 500, convertUnitTo: 'deg' },
    trueWindAngle: { path: 'self.environment.wind.angleTrueWater', source: 'default', sampleTime: 500, convertUnitTo: 'deg' },
    trueWindSpeed: { path: 'self.environment.wind.speedTrue', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
    nextWaypointBearing: { path: 'self.navigation.course.calcValues.bearingTrue', source: 'default', sampleTime: 500, convertUnitTo: 'deg' },
    set: { path: 'self.environment.current.setTrue', source: 'default', sampleTime: 500, convertUnitTo: 'deg' },
    drift: { path: 'self.environment.current.drift', source: 'default', sampleTime: 500, convertUnitTo: 'knots' }
  },
  windSectorEnable: true,
  windSectorWindowSeconds: 5,
  laylineEnable: true,
  laylineAngle: 40,
  waypointEnable: true,
  driftEnable: true,
  twsEnable: true,
  speedEnable: true,
  tackEnable: true,
  waypointVmgEnable: true
} satisfies WidgetConfig;

export type RacesteerConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  headingPath: { description: 'True Heading', pathType: 'number', pathSkUnitsFilter: 'rad' },
  tackTrue: {
    description: 'True Tack',
    pathType: 'number',
    path: 'self.performance.tackTrue',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  polarSpeedRatio: {
    description: 'Polar Speed Ratio',
    pathType: 'number',
    path: 'self.performance.polarSpeedRatio',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'ratio'
  },
  boatSpeed: { description: 'Boat Speed', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  targetAngle: {
    description: 'Target Angle',
    pathType: 'number',
    path: 'self.performance.targetAngle',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  optimalWindAngle: {
    description: 'Optimal Wind Angle',
    pathType: 'number',
    path: 'self.performance.optimumWindAngle',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  targetVMG: {
    description: 'Target Velocity Made Good',
    pathType: 'number',
    path: 'self.performance.targetVelocityMadeGood',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'knots'
  },
  VMG: {
    description: 'Velocity Made Good',
    pathType: 'number',
    path: 'self.performance.velocityMadeGood',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'knots'
  },
  appWindAngle: { description: 'Apparent Wind Angle', pathType: 'number', pathSkUnitsFilter: 'rad' },
  trueWindAngle: { description: 'True Wind Angle', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'rad' },
  trueWindSpeed: { description: 'True Wind Speed', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  nextWaypointBearing: { description: 'Next Waypoint True Bearing', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'rad' },
  vmgToWaypoint: {
    description: 'Velocity Made Good to Waypoint',
    pathType: 'number',
    path: 'self.performance.velocityMadeGoodToWaypoint',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'knots'
  },
  set: { description: 'True Drift Set', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'rad' },
  drift: { description: 'Drift Speed Impact', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<RacesteerConfig> = [
  {
    kind: 'group', label: 'Wind Guides', options: [
      { kind: 'toggle', key: 'laylineEnable', label: 'Target Laylines', wide: true },
      { kind: 'toggle', key: 'windSectorEnable', label: 'Wind Sectors' },
      { kind: 'number', key: 'windSectorWindowSeconds', label: 'Sector Duration (sec)', placeholder: 'Select or enter duration...', min: 1, max: 90 }
    ]
  },
  {
    kind: 'group', label: 'Markers', options: [
      { kind: 'toggle', key: 'waypointEnable', label: 'Next Waypoint' },
      { kind: 'toggle', key: 'driftEnable', label: 'Drift', wide: true }
    ]
  },
  {
    kind: 'group', label: 'Corner Readouts', options: [
      { kind: 'toggle', key: 'twsEnable', label: 'True Wind Speed (top left)' },
      { kind: 'toggle', key: 'speedEnable', label: 'Boat Speed (top right)' },
      { kind: 'toggle', key: 'tackEnable', label: 'Tack / Gybe (bottom left)' },
      {
        kind: 'toggle', key: 'waypointVmgEnable', label: 'Waypoint VMG (bottom right)',
        enabledWhen: config => config.waypointEnable === true
      }
    ]
  }
];

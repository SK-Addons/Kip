import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import type { CornerSize } from '../../widget-kit/gauges/corner-readout';
import { cornersTab } from '../../widget-kit/options/corner-options';

/** The paths whose reading a corner can show, by their key. */
export type CornerPath = 'trueWindSpeed' | 'appWindSpeed' | 'boatSpeed' | 'vmgToWaypoint' | 'depthPath';
/** What a corner shows: nothing, a path, or the heading after a tack or a gybe, which KIP works out. */
export type CornerReadout = 'none' | 'tack' | CornerPath;

export const DEFAULT_CONFIG = {
  filterSelfPaths: true,
  paths: {
    headingPath: { path: 'self.navigation.headingTrue', source: 'default', sampleTime: 500 },
    boatSpeed: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
    appWindSpeed: { path: 'self.environment.wind.speedApparent', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
    trueWindAngle: { path: 'self.environment.wind.angleTrueWater', source: 'default', sampleTime: 500 },
    trueWindSpeed: { path: 'self.environment.wind.speedTrue', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
    nextWaypointBearing: { path: 'self.navigation.course.calcValues.bearingTrue', source: 'default', sampleTime: 500 },
    vmgToWaypoint: { path: 'self.performance.velocityMadeGoodToWaypoint', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
    depthPath: { path: 'self.environment.depth.belowTransducer', source: 'default', sampleTime: 500, convertUnitTo: 'm' },
    set: { path: 'self.environment.current.setTrue', source: 'default', sampleTime: 500 },
    drift: { path: 'self.environment.current.drift', source: 'default', sampleTime: 500, convertUnitTo: 'knots' }
  },
  windSectorEnable: true,
  windSectorWindowSeconds: 5,
  laylineEnable: true,
  waypointEnable: true,
  driftEnable: true,
  cornerSize: 'large' as CornerSize,
  corners: {
    topLeft: { readout: 'trueWindSpeed' as CornerReadout },
    topRight: { readout: 'boatSpeed' as CornerReadout },
    bottomLeft: { readout: 'tack' as CornerReadout },
    bottomRight: { readout: 'vmgToWaypoint' as CornerReadout }
  }
} satisfies WidgetConfig;

export type RacesteerConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  headingPath: { description: 'True Heading', pathType: 'number', convertUnitTo: 'deg', pathSkUnitsFilter: 'rad' },
  polarSpeedRatio: {
    description: 'Polar Speed Ratio',
    pathType: 'number',
    noDataHint: 'For the speed line. In the Polar Performance plugin, check that "Polar speed & ratio" is on.',
    path: 'self.performance.polarSpeedRatio',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'ratio'
  },
  boatSpeed: {
    description: 'Boat Speed',
    pathType: 'number',
    pathRequired: false,
    pathSkUnitsFilter: 'm/s',
    // Smoothed first: the plugin works out the performance from it, so the speed shown agrees with the speed line.
    suggestedPaths: ['self.performance.boatSpeedDamped', 'self.navigation.speedThroughWater', 'self.navigation.speedOverGround']
  },
  targetAngle: {
    description: 'Target Angle',
    pathType: 'number',
    noDataHint: 'For the laylines, the wind sectors and Tack / Gybe. In the Polar Performance plugin, check that "Target TWA & VMG" is on.',
    path: 'self.performance.targetAngle',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  targetAngleError: {
    description: 'Gap to the Target Angle',
    pathType: 'number',
    noDataHint: 'For the color of the true wind marker. In the Polar Performance plugin, check that "Optimum wind angle" is on.',
    path: 'self.performance.optimumWindAngle',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'deg'
  },
  targetVMG: {
    description: 'Target Velocity Made Good',
    pathType: 'number',
    noDataHint: 'For the gap to the target VMG. In the Polar Performance plugin, check that "Target TWA & VMG" is on.',
    path: 'self.performance.targetVelocityMadeGood',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'knots'
  },
  VMG: {
    description: 'Velocity Made Good',
    pathType: 'number',
    noDataHint: 'For Wind VMG. In the Polar Performance plugin, check that "VMG & polar VMG" is on.',
    path: 'self.performance.velocityMadeGood',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'knots'
  },
  appWindSpeed: { description: 'Apparent Wind Speed', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  trueWindAngle: {
    description: 'True Wind Angle',
    pathType: 'number',
    convertUnitTo: 'deg',
    pathRequired: false,
    pathSkUnitsFilter: 'rad',
    suggestedPaths: ['self.environment.wind.angleTrueWaterDamped', 'self.environment.wind.angleTrueWater']
  },
  trueWindSpeed: { description: 'True Wind Speed', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  nextWaypointBearing: { description: 'Next Waypoint True Bearing', pathType: 'number', convertUnitTo: 'deg', pathRequired: false, pathSkUnitsFilter: 'rad' },
  vmgToWaypoint: { description: 'Velocity Made Good to Waypoint', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  depthPath: { description: 'Depth', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm' },
  set: { description: 'True Drift Set', pathType: 'number', convertUnitTo: 'deg', pathRequired: false, pathSkUnitsFilter: 'rad' },
  drift: { description: 'Drift Speed Impact', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' }
} satisfies WidgetPaths;

const showsWindSectors = (config: RacesteerConfig): boolean => config.windSectorEnable === true;

/** What a corner can show, each with the group of its units; the heading after a tack has no unit to choose. No zones: the colours of this widget tell the performance. */
const READOUTS: readonly { value: Exclude<CornerReadout, 'none'>; label: string; units?: string }[] = [
  { value: 'trueWindSpeed', label: 'True Wind Speed', units: 'Speed' },
  { value: 'appWindSpeed', label: 'Apparent Wind Speed', units: 'Speed' },
  { value: 'boatSpeed', label: 'Boat Speed', units: 'Speed' },
  { value: 'tack', label: 'Tack / Gybe' },
  { value: 'vmgToWaypoint', label: 'Waypoint VMG', units: 'Speed' },
  { value: 'depthPath', label: 'Depth', units: 'Length' }
];

export const OPTIONS: WidgetOptions<RacesteerConfig> = [
  {
    kind: 'group', label: 'Wind Guides', options: [
      { kind: 'toggle', key: 'laylineEnable', label: 'Target Laylines', wide: true },
      { kind: 'toggle', key: 'windSectorEnable', label: 'Wind Sectors' },
      { kind: 'number', key: 'windSectorWindowSeconds', label: 'Sector Duration (sec)', min: 1, max: 90, enabledWhen: showsWindSectors }
    ]
  },
  {
    kind: 'group', label: 'Markers', options: [
      { kind: 'toggle', key: 'waypointEnable', label: 'Next Waypoint' },
      { kind: 'toggle', key: 'driftEnable', label: 'Drift', wide: true }
    ]
  },
  cornersTab<RacesteerConfig>(READOUTS, false)
];

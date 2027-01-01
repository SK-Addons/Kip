import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { OptionGroup, WidgetOptions } from '../../core/widget/widget-options';
import type { CornerSize } from '../../widget-kit/gauges/corner-readout';

/** The paths whose reading a corner can show, by their key. */
export type CornerPath = 'appWindSpeed' | 'trueWindSpeed' | 'speedPath' | 'speedOverGround' | 'vmg' | 'depthPath';
type CornerReadout = 'none' | CornerPath;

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
    speedPath: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' },
    speedOverGround: { path: 'self.navigation.speedOverGround', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' },
    vmg: { path: 'self.performance.velocityMadeGood', source: 'default', sampleTime: 1000, convertUnitTo: 'knots' }
  },
  compassModeEnabled: false,
  windSectorEnable: true,
  windSectorWindowSeconds: 5,
  laylineEnable: true,
  laylineAngle: 40,
  waypointEnable: true,
  courseOverGroundEnable: true,
  driftEnable: true,
  twaEnable: true,
  cornerSize: 'large' as CornerSize,
  corners: {
    topLeft: { readout: 'appWindSpeed' as CornerReadout, ignoreZones: false },
    topRight: { readout: 'trueWindSpeed' as CornerReadout, ignoreZones: false },
    bottomLeft: { readout: 'speedPath' as CornerReadout, ignoreZones: false },
    bottomRight: { readout: 'depthPath' as CornerReadout, ignoreZones: false }
  }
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
  speedPath: { description: 'Boat Speed (STW or SOG)', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  speedOverGround: { description: 'Speed Over Ground', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' },
  vmg: { description: 'Velocity Made Good', pathType: 'number', pathRequired: false, pathSkUnitsFilter: 'm/s' }
} satisfies WidgetPaths;

const showsLaylines = (config: WindsteerConfig): boolean => config.laylineEnable === true;
const showsWindSectors = (config: WindsteerConfig): boolean => config.windSectorEnable === true;

const CORNER_SIZES: readonly { value: CornerSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' }
];

/** What a corner can show, each with the group of its units. */
const READOUTS: readonly { value: CornerPath; label: string; units: string }[] = [
  { value: 'appWindSpeed', label: 'Apparent Wind Speed', units: 'Speed' },
  { value: 'trueWindSpeed', label: 'True Wind Speed', units: 'Speed' },
  { value: 'speedPath', label: 'Boat Speed', units: 'Speed' },
  { value: 'speedOverGround', label: 'Speed Over Ground', units: 'Speed' },
  { value: 'vmg', label: 'VMG', units: 'Speed' },
  { value: 'depthPath', label: 'Depth', units: 'Length' }
];

/** The section of a corner: what it shows, in which unit, and whether it follows the zones. */
function cornerSection(corner: keyof WindsteerConfig['corners'], label: string): OptionGroup<WindsteerConfig> {
  return {
    kind: 'group', label, half: true, options: [
      { kind: 'select', key: `corners.${corner}.readout`, label: 'Readout', choices: [{ value: 'none', label: 'None' }, ...READOUTS] },
      ...READOUTS.map(({ value, units }) => ({
        kind: 'unit', key: `paths.${value}.convertUnitTo`, label: 'Unit', group: units,
        shownWhen: (config: WindsteerConfig) => config.corners[corner].readout === value
      } as const)),
      {
        kind: 'toggle', key: `corners.${corner}.ignoreZones`, label: 'Ignore Zones configuration',
        shownWhen: config => config.corners[corner].readout !== 'none'
      }
    ]
  };
}

export const OPTIONS: WidgetOptions<WindsteerConfig> = [
  {
    kind: 'group', label: 'Wind Guides', options: [
      { kind: 'toggle', key: 'laylineEnable', label: 'Close-hauled Lines' },
      { kind: 'number', key: 'laylineAngle', label: 'Optimal Close-hauled Angle', min: 10, max: 90, enabledWhen: showsLaylines },
      { kind: 'toggle', key: 'windSectorEnable', label: 'Wind Sectors' },
      { kind: 'number', key: 'windSectorWindowSeconds', label: 'Sector Duration (sec)', min: 1, max: 90, enabledWhen: showsWindSectors },
      { kind: 'toggle', key: 'twaEnable', label: 'True Wind Angle Indicator', wide: true }
    ]
  },
  {
    kind: 'group', key: 'compassModeEnabled', label: 'Advanced', options: [
      { kind: 'toggle', key: 'courseOverGroundEnable', label: 'Course Over Ground' },
      { kind: 'toggle', key: 'waypointEnable', label: 'Next Waypoint' },
      { kind: 'toggle', key: 'driftEnable', label: 'Drift', wide: true }
    ]
  },
  {
    kind: 'tab', label: 'Corner Readouts', options: [
      { kind: 'group', label: 'All Corners', options: [{ kind: 'select', key: 'cornerSize', label: 'Size', choices: CORNER_SIZES }] },
      cornerSection('topLeft', 'Top Left'),
      cornerSection('topRight', 'Top Right'),
      cornerSection('bottomLeft', 'Bottom Left'),
      cornerSection('bottomRight', 'Bottom Right')
    ]
  }
];

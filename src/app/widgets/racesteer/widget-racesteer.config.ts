import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: false,
  filterSelfPaths: true,
  paths: {
    headingPath: { description: 'True Heading', path: 'self.navigation.headingTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
    tackTrue: { description: 'True Tack', path: 'self.performance.tackTrue', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: true, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
    polarSpeedRatio: { description: 'Polar Speed Ratio', path: 'self.performance.polarSpeedRatio', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'ratio', sampleTime: 500 },
    boatSpeed: { description: 'Boat Speed', path: 'self.performance.boatSpeedDamped', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'm/s', convertUnitTo: 'knots', sampleTime: 500 },
    targetAngle: { description: 'Target Angle', path: 'self.performance.targetAngle', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'deg', sampleTime: 500 },
    optimalWindAngle: { description: 'Optimal Wind Angle', path: 'self.performance.optimumWindAngle', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'deg', sampleTime: 500 },
    targetVMG: { description: 'Target Velocity Made Good', path: 'self.performance.targetVelocityMadeGood', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'knots', sampleTime: 500 },
    VMG: { description: 'Velocity Made Good', path: 'self.performance.velocityMadeGood', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'knots', sampleTime: 500 },
    appWindAngle: { description: 'Apparent Wind Angle', path: 'self.environment.wind.angleApparent', source: 'default', pathType: 'number', isPathConfigurable: true, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
    trueWindAngle: { description: 'True Wind Angle', path: 'self.environment.wind.angleTrueWater', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
    trueWindSpeed: { description: 'True Wind Speed', path: 'self.environment.wind.speedTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'm/s', convertUnitTo: 'knots', sampleTime: 500 },
    nextWaypointBearing: { description: 'Next Waypoint True Bearing', path: 'self.navigation.course.calcValues.bearingTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
    vmgToWaypoint: { description: 'Velocity Made Good to Waypoint', path: 'self.performance.velocityMadeGoodToWaypoint', source: 'default', pathType: 'number', isPathConfigurable: false, pathRequired: false, convertUnitTo: 'knots', sampleTime: 500 },
    set: { description: 'True Drift Set', path: 'self.environment.current.setTrue', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'rad', convertUnitTo: 'deg', sampleTime: 500 },
    drift: { description: 'Drift Speed Impact', path: 'self.environment.current.drift', source: 'default', pathType: 'number', isPathConfigurable: true, pathRequired: false, pathSkUnitsFilter: 'm/s', convertUnitTo: 'knots', sampleTime: 500 }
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

export type RacesteerConfig = ConfigOf<typeof DEFAULT_CONFIG>;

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

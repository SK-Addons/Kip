import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  displayName: 'DTS',
  filterSelfPaths: true,
  playBeeps: true,
  convertUnitTo: 'm',
  numDecimal: 0,
  ignoreZones: true,
  color: 'contrast'

} satisfies WidgetConfig;

export type RacerLineConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  dtsPath: {
    description: 'Distance to Start Line',
    pathType: 'number',
    path: 'self.navigation.racing.distanceStartline',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'm'
  },
  lineLengthPath: {
    description: 'Length of the start line',
    pathType: 'number',
    path: 'self.navigation.racing.startLineLength',
    source: 'default',
    sampleTime: 1000,
    convertUnitTo: 'm'
  },
  lineBiasPath: {
    description: 'Bias of the start line to starboard end',
    pathType: 'number',
    path: 'self.navigation.racing.stbLineBias',
    source: 'default',
    sampleTime: 1000,
    convertUnitTo: 'm'
  },
  startLineNamePath: {
    description: 'The current named start line',
    pathType: 'string',
    path: 'self.navigation.racing.lines.startLineName',
    source: 'default',
    sampleTime: 1000
  },
  linesPath: {
    description: 'The known named lines',
    pathType: null,
    path: 'self.navigation.racing.lines.lines',
    source: 'default',
    sampleTime: 1000
  },
  ttlPath: {
    description: 'Time to sail to the start line in seconds',
    pathType: 'number',
    path: 'self.navigation.racing.timeToLine',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 's'
  },
  ttbPath: {
    description: 'Time to delay before sailing to the start line in seconds',
    pathType: 'number',
    path: 'self.navigation.racing.timeToBurn',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 's'
  }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<RacerLineConfig> = [
  {
    kind: 'group', label: 'Readout', options: [
      DECIMAL_PLACES,
      { kind: 'unit', key: 'convertUnitTo', label: 'Display Units', group: 'Length' }
    ]
  },
  {
    kind: 'group', label: 'Sound', options: [
      { kind: 'toggle', key: 'playBeeps', label: 'Enable beeps on count down' }
    ]
  }
];

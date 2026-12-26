import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'TTS',
  playBeeps: true,
  filterSelfPaths: true,
  color: 'contrast',
  ignoreZones: true
} satisfies WidgetConfig;

export type RacerTimerConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  ttsPath: {
    description: 'Time to the Start in seconds',
    pathType: 'number',
    path: 'self.navigation.racing.timeToStart',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 's'
  },
  startTimePath: {
    description: 'Time of the start',
    pathType: 'Date',
    path: 'self.navigation.racing.startTime',
    source: 'default',
    sampleTime: 500
  },
  dtsPath: {
    description: 'Distance to Start Line path, used to determine OCS',
    pathType: 'number',
    path: 'self.navigation.racing.distanceStartline',
    source: 'default',
    sampleTime: 500,
    convertUnitTo: 'm'
  }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<RacerTimerConfig> = [
  {
    kind: 'group', label: 'Sound', options: [
      { kind: 'toggle', key: 'playBeeps', label: 'Enable beeps on count down' }
    ]
  }
];

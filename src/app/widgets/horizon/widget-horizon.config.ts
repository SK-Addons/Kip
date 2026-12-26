import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Pitch & Heel',
  filterSelfPaths: true,
  gauge: {
    type: 'horizon',
    showPitch: true,
    showRoll: true,
    readoutPosition: 'bottom' as 'bottom' | 'left' | 'right',
    sideLabel: true,
    invertPitch: false,
    invertRoll: false
  },
  color: 'contrast'
} satisfies WidgetConfig;

export type HorizonConfig = ConfigOf<typeof DEFAULT_CONFIG, typeof PATHS>;

export const PATHS = {
  gaugePitchPath: {
    description: 'Attitude Pitch Data',
    pathType: 'number',
    path: 'self.navigation.attitude.pitch',
    source: 'default',
    sampleTime: 1000,
    convertUnitTo: 'deg'
  },
  gaugeRollPath: {
    description: 'Attitude Roll Data',
    pathType: 'number',
    path: 'self.navigation.attitude.roll',
    source: 'default',
    sampleTime: 1000,
    convertUnitTo: 'deg'
  }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<HorizonConfig> = [
  {
    kind: 'group', label: 'Horizon', options: [
      {
        kind: 'select', key: 'gauge.readoutPosition', label: 'Values position',
        choices: [{ value: 'bottom', label: 'Bottom' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]
      },
      { kind: 'toggle', key: 'gauge.sideLabel', label: 'Show Direction Labels' }
    ]
  },
  {
    kind: 'group', key: 'gauge.showRoll', label: 'Heel', options: [
      { kind: 'toggle', key: 'gauge.invertRoll', label: 'Reverse Heel Axis' }
    ]
  },
  {
    kind: 'group', key: 'gauge.showPitch', label: 'Pitch', options: [
      { kind: 'toggle', key: 'gauge.invertPitch', label: 'Reverse Pitch Axis' }
    ]
  }
];

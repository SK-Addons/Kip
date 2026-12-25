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
    kind: 'select', key: 'gauge.readoutPosition', label: 'Values position',
    choices: [{ value: 'bottom', label: 'Bottom' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]
  },
  { kind: 'toggle', key: 'gauge.sideLabel', label: 'Show Direction Labels' },
  // Each axis with its reverse option, heel before pitch.
  { kind: 'toggle', key: 'gauge.showRoll', label: 'Show Heel' },
  { kind: 'toggle', key: 'gauge.invertRoll', label: 'Reverse Heel Axis', enabledWhen: config => config.gauge?.showRoll === true },
  { kind: 'toggle', key: 'gauge.showPitch', label: 'Show Pitch' },
  { kind: 'toggle', key: 'gauge.invertPitch', label: 'Reverse Pitch Axis', enabledWhen: config => config.gauge?.showPitch === true }
];

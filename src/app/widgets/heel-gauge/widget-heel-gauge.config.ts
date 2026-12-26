import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  displayName: 'Heel',
  filterSelfPaths: true,
  paths: {
    angle: { path: 'self.navigation.attitude.roll', source: 'default', sampleTime: 1000, convertUnitTo: 'deg' }
  },
  gauge: {
    type: 'angle',
    invertAngle: false,
    sideLabel: true
  },
  numInt: 1,
  numDecimal: 0,
  color: 'contrast'
} satisfies WidgetConfig;

export type HeelGaugeConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const PATHS = {
  angle: { description: 'Heel / Roll / Other Angle', pathType: 'number' }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<HeelGaugeConfig> = [
  {
    kind: 'group', label: 'Dial', options: [
      { kind: 'toggle', key: 'gauge.sideLabel', label: 'Show Direction Label' },
      { kind: 'toggle', key: 'gauge.invertAngle', label: 'Reverse Angle' }
    ]
  }
];

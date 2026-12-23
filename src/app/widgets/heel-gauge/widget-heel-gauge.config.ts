import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Heel',
  filterSelfPaths: true,
  paths: {
    angle: {
      description: 'Heel / Roll / Other Angle',
      path: 'self.navigation.attitude.roll',
      source: 'default',
      pathType: 'number',
      isPathConfigurable: true,
      convertUnitTo: 'deg',
      sampleTime: 1000,
      pathRequired: true
    }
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

export const OPTIONS: WidgetOptions<HeelGaugeConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'toggle', key: 'gauge.sideLabel', label: 'Show Direction Label' },
  { kind: 'toggle', key: 'gauge.invertAngle', label: 'Reverse Angle' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

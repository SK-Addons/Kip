import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: false,
  displayName: 'DTS',
  filterSelfPaths: true,
  playBeeps: true,
  convertUnitTo: 'm',
  numDecimal: 0,
  ignoreZones: true,
  color: 'contrast',
  paths: {
    dtsPath: {
      description: 'Distance to Start Line',
      path: 'self.navigation.racing.distanceStartline',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: 'm',
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: 'm',
      sampleTime: 500
    },
    lineLengthPath: {
      description: 'Length of the start line',
      path: 'self.navigation.racing.startLineLength',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: 'm',
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: 'm',
      sampleTime: 1000
    },
    lineBiasPath: {
      description: 'Bias of the start line to starboard end',
      path: 'self.navigation.racing.stbLineBias',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: 'm',
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: 'm',
      sampleTime: 1000
    },
    startLineNamePath: {
      description: 'The current named start line',
      path: 'self.navigation.racing.lines.startLineName',
      source: 'default',
      pathType: 'string',
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: undefined,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: null,
      sampleTime: 1000
    },
    linesPath: {
      description: 'The known named lines',
      path: 'self.navigation.racing.lines.lines',
      source: 'default',
      pathType: null,
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: undefined,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: null,
      sampleTime: 1000
    },
    ttlPath: {
      description: 'Time to sail to the start line in seconds',
      path: 'self.navigation.racing.timeToLine',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: 's',
      showConvertUnitTo: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 's',
      sampleTime: 500
    },
    ttbPath: {
      description: 'Time to delay before sailing to the start line in seconds',
      path: 'self.navigation.racing.timeToBurn',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      convertUnitTo: 's',
      showConvertUnitTo: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 's',
      sampleTime: 500
    },
  }
} satisfies WidgetConfig;

export type RacerLineConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<RacerLineConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'number', key: 'numDecimal', label: 'Decimal Places', min: 0, max: 5, required: true },
  { kind: 'unit', key: 'convertUnitTo', label: 'Display Units', group: 'Length' },
  { kind: 'toggle', key: 'playBeeps', label: 'Enable beeps on count down' },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

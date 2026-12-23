import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Pitch & Heel',
  filterSelfPaths: true,
  paths: {
    gaugePitchPath: {
      description: 'Attitude Pitch Data',
      path: 'self.navigation.attitude.pitch',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      sampleTime: 1000
    },
    gaugeRollPath: {
      description: 'Attitude Roll Data',
      path: 'self.navigation.attitude.roll',
      source: 'default',
      pathType: 'number',
      pathRequired: false,
      isPathConfigurable: false,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      convertUnitTo: 'deg',
      sampleTime: 1000
    }
  },
  gauge: {
    type: 'horizon',
    showPitch: true,
    showRoll: true,
    readoutPosition: 'bottom',
    sideLabel: true,
    invertPitch: false,
    invertRoll: false
  },
  color: 'contrast'
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  {
    kind: 'select', key: 'gauge.readoutPosition', label: 'Values position',
    choices: [{ value: 'bottom', label: 'Bottom' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]
  },
  { kind: 'toggle', key: 'gauge.sideLabel', label: 'Show Direction Labels' },
  // Each axis with its reverse option, heel before pitch.
  { kind: 'toggle', key: 'gauge.showRoll', label: 'Show Heel' },
  { kind: 'toggle', key: 'gauge.invertRoll', label: 'Reverse Heel Axis', enabledWhen: config => config.gauge?.showRoll === true },
  { kind: 'toggle', key: 'gauge.showPitch', label: 'Show Pitch' },
  { kind: 'toggle', key: 'gauge.invertPitch', label: 'Reverse Pitch Axis', enabledWhen: config => config.gauge?.showPitch === true },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

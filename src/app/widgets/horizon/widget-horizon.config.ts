import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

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

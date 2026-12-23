import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: {
      description: 'Numeric Data',
      path: null,
      source: null,
      pathType: 'number',
      suppressBootstrapNull: true,
      isPathConfigurable: true,
      showPathSkUnitsFilter: false,
      pathSkUnitsFilter: 'rad',
      showConvertUnitTo: false,
      convertUnitTo: 'deg',
      sampleTime: 500
    }
  },
    supportAutomaticHistoricalSeries: true,
    gauge: {
    type: 'ngRadial',
    subType: 'baseplateCompass', // marineCompass, baseplateCompass
    enableTicks: true,
    compassUseNumbers: false,
    showValueBox: false
  },
  color: "contrast",
  ignoreZones: false
};

import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    "numericPath": {
      description: "Numeric Data",
      path: null,
      source: null,
      pathType: "number",
      suppressBootstrapNull: true,
      isPathConfigurable: true,
      convertUnitTo: "unitless",
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      sampleTime: 500
    }
  },
  showMax: false,
  showMin: false,
  numDecimal: 1,
  showMiniChart: false,
  yScaleMin: 0,
  yScaleMax: 10,
  inverseYAxis: false,
  verticalChart: false,
  color: 'contrast',
  ignoreZones: false
};

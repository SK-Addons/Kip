import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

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

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  {
    kind: 'select', key: 'gauge.subType', label: 'Rotation Element', wide: true,
    choices: [
      { value: 'marineCompass', label: 'Dial (Marine Compass)' },
      { value: 'baseplateCompass', label: 'Needle (Base plate compass)' }
    ]
  },
  { kind: 'toggle', key: 'gauge.showValueBox', label: 'Show value box' },
  { kind: 'toggle', key: 'gauge.compassUseNumbers', label: 'Show cardinal degrees' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];

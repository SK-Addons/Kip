import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  supportAutomaticHistoricalSeries: true,
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: {
      description: 'Numeric Data',
      path: null,
      source: null,
      pathType: 'number',
      isPathConfigurable: true,
      showPathSkUnitsFilter: true,
      pathSkUnitsFilter: null,
      convertUnitTo: 'unitless',
      sampleTime: 500
    }
  },
  displayScale: { type: 'linear', lower: 0, upper: 100 },
  gauge: {
    type: 'steel',
    subType: 'radial',
    backgroundColor: 'carbon',
    faceColor: 'anthracite',
    radialSize: 'full',
    digitalMeter: false
  },
  numDecimal: 2,
  ignoreZones: false
} satisfies WidgetConfig;

export type GaugeSteelConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<GaugeSteelConfig> = [
  { kind: 'text', key: 'displayName', label: 'Widget Label', placeholder: 'Enter a label to display', wide: true },
  { kind: 'number', key: 'displayScale.lower', label: 'Scale Start', placeholder: 'Enter number...' },
  { kind: 'number', key: 'displayScale.upper', label: 'Scale End', placeholder: 'Enter number...' },
  { kind: 'number', key: 'numDecimal', label: 'Decimal Places', min: 0, max: 5, required: true },
  { kind: 'toggle', key: 'ignoreZones', label: 'Ignore Zones configuration' },
  {
    kind: 'select', key: 'gauge.backgroundColor', label: 'Background Style',
    choices: [
      { value: 'darkGray', label: 'Dark Gray' },
      { value: 'satinGray', label: 'Satin Gray' },
      { value: 'lightGray', label: 'Light Gray' },
      { value: 'white', label: 'White' },
      { value: 'black', label: 'Black' },
      { value: 'beige', label: 'Beige' },
      { value: 'brown', label: 'Brown' },
      { value: 'red', label: 'Red' },
      { value: 'green', label: 'Green' },
      { value: 'blue', label: 'Blue' },
      { value: 'anthracite', label: 'Anthracite' },
      { value: 'mud', label: 'Mud' },
      { value: 'punchedSheet', label: 'Punched Sheet' },
      { value: 'carbon', label: 'Carbon' },
      { value: 'stainless', label: 'Stainless' },
      { value: 'brushedMetal', label: 'Brushed Metal' },
      { value: 'brushedStainless', label: 'Brushed Stainless' },
      { value: 'turned', label: 'Turned' }
    ]
  },
  {
    kind: 'select', key: 'gauge.faceColor', label: 'Frame Style',
    choices: [
      { value: 'blackMetal', label: 'Black Metal' },
      { value: 'metal', label: 'Metal' },
      { value: 'shinyMetal', label: 'Shiny Metal' },
      { value: 'brass', label: 'Brass' },
      { value: 'steel', label: 'Steel' },
      { value: 'chrome', label: 'Chrome' },
      { value: 'gold', label: 'Gold' },
      { value: 'anthracite', label: 'Anthracite' },
      { value: 'tiltedGray', label: 'Tilted Gray' },
      { value: 'tiltedBlack', label: 'Tilted Black' },
      { value: 'glossyMetal', label: 'Glossy Metal' }
    ]
  },
  {
    kind: 'tab', label: 'Settings', options: [
      {
        kind: 'select', key: 'gauge.subType', label: 'Gauge Type',
        choices: [{ value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }]
      },
      { kind: 'toggle', key: 'gauge.digitalMeter', label: 'Digital display', shownWhen: config => config.gauge?.subType === 'linear' },
      {
        kind: 'select', key: 'gauge.radialSize', label: 'Dial Size', shownWhen: config => config.gauge?.subType === 'radial',
        choices: [
          { value: 'quarter', label: '1/4' },
          { value: 'half', label: '1/2' },
          { value: 'three-quarter', label: '3/4' },
          { value: 'full', label: 'Full' }
        ]
      }
    ]
  }
];

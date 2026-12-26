import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetPaths } from '../../core/widget/widget-paths';
import type { WidgetOptions } from '../../core/widget/widget-options';
import { DECIMAL_PLACES } from '../../widget-kit/options/common-options';

export const DEFAULT_CONFIG = {
  displayName: 'Gauge Label',
  filterSelfPaths: true,
  paths: {
    gaugePath: { path: null, source: null, sampleTime: 500, convertUnitTo: 'unitless' }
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

export const PATHS = {
  gaugePath: { description: 'Numeric Data', pathType: 'number', showPathSkUnitsFilter: true }
} satisfies WidgetPaths;

export const OPTIONS: WidgetOptions<GaugeSteelConfig> = [
  {
    kind: 'group', label: 'Scale', options: [
      { kind: 'number', key: 'displayScale.lower', label: 'Scale Start' },
      { kind: 'number', key: 'displayScale.upper', label: 'Scale End' }
    ]
  },
  {
    kind: 'group', label: 'Readout', options: [
      DECIMAL_PLACES
    ]
  },
  {
    kind: 'group', label: 'Look', options: [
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
      }
    ]
  },
  {
    kind: 'tab', label: 'Settings', options: [
      {
        kind: 'group', label: 'Gauge', options: [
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
    ]
  }
];

import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  filterSelfPaths: false,
  ais: {
    filters: {
      anchoredMoored: false,
      noCollisionRisk: false,
      allAton: false,
      allButSar: false,
      allVessels: false,
      vesselTypes: []
    },
    viewMode: 'course-up',
    rangeRings: [1, 3, 6, 12, 24, 48],
    rangeIndex: '3',
    showCogVectors: true,
    cogVectorsMinutes: 10,
    showLostTargets: true,
    showUnconfirmedTargets: true,
    showSelf: true
  },
  color: 'grey'
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'select', key: 'ais.viewMode', label: 'View Mode',
    choices: [{ value: 'north-up', label: 'North Up' }, { value: 'course-up', label: 'Course Up' }]
  },
  {
    kind: 'select', key: 'ais.rangeIndex', label: 'Fully Visible Rings Range',
    choices: [
      { value: '0', label: '1 miles' },
      { value: '1', label: '3 miles' },
      { value: '2', label: '6 miles' },
      { value: '3', label: '12 miles' },
      { value: '4', label: '24 miles' },
      { value: '5', label: '48 miles' }
    ]
  },
  { kind: 'toggle', key: 'ais.showCogVectors', label: 'Plot target COG vector' },
  { kind: 'number', key: 'ais.cogVectorsMinutes', label: 'COG plot length (minutes)', placeholder: 'Enter or select duration...', min: 1, max: 120 },
  { kind: 'toggle', key: 'ais.showUnconfirmedTargets', label: 'Show unconfirmed targets' },
  { kind: 'toggle', key: 'ais.showLostTargets', label: 'Show lost targets' },
  { kind: 'toggle', key: 'ais.showSelf', label: 'Show own ship icon' },
  {
    kind: 'tab', label: 'Filter', options: [
      {
        kind: 'group', label: 'Categories', options: [
          { kind: 'toggle', key: 'ais.filters.anchoredMoored', label: 'Anchored/Moored' },
          { kind: 'toggle', key: 'ais.filters.allAton', label: 'All AtoN' },
          { kind: 'toggle', key: 'ais.filters.allButSar', label: 'All but SAR' },
          { kind: 'toggle', key: 'ais.filters.allVessels', label: 'All Vessels' }
        ]
      },
      {
        kind: 'group', label: 'Types of vessels', options: [
          { kind: 'own', key: 'ais.filters.vesselTypes', wide: true, load: () => import('./vessel-types-option/vessel-types-option.component').then(m => m.VESSEL_TYPES) }
        ]
      }
    ]
  }
];

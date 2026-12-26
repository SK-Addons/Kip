import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export interface IAISRadarFilterConfig {
  /** Hide targets that are anchored or moored. */
  anchoredMoored?: boolean;
  /** Hide targets that have no collision risk. */
  noCollisionRisk?: boolean;
  /** Hide all AtoN targets. */
  allAton?: boolean;
  /** Hide all targets except SAR. */
  allButSar?: boolean;
  /** Hide all vessel targets. */
  allVessels?: boolean;
  /** Hide vessel targets matching the given vessel type keys. */
  vesselTypes?: string[];
}

export type ViewMode = 'course-up' | 'north-up';

export interface IAISRadarConfig {
  /** Optional filter settings for AIS targets. */
  filters?: IAISRadarFilterConfig;
  /** Radar orientation: follow vessel course or keep north at the top. */
  viewMode: ViewMode;
  /** List of selectable radar ranges in nautical miles. */
  rangeRings: number[];
  /** Zero-based index into rangeRings that selects the active range. */
  rangeIndex: string;
  /** Enable/disable drawing AIS motion vectors. */
  showCogVectors: boolean;
  /** COG projection vector duration in minutes. */
  cogVectorsMinutes: number;
  /** Show targets that are marked as lost. */
  showLostTargets: boolean;
  /** Show targets that are not yet confirmed. */
  showUnconfirmedTargets: boolean;
  /** Show own ship icon */
  showSelf: boolean;
}

export const DEFAULT_CONFIG = {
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
  } as IAISRadarConfig,
  color: 'grey'
} satisfies WidgetConfig;

export type AisRadarConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<AisRadarConfig> = [
  {
    kind: 'group', label: 'Radar', options: [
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
      { kind: 'toggle', key: 'ais.showSelf', label: 'Show own ship icon' }
    ]
  },
  {
    kind: 'group', label: 'Targets', options: [
      { kind: 'toggle', key: 'ais.showUnconfirmedTargets', label: 'Show unconfirmed targets' },
      { kind: 'toggle', key: 'ais.showLostTargets', label: 'Show lost targets' }
    ]
  },
  {
    kind: 'group', key: 'ais.showCogVectors', label: 'COG Vectors', options: [
      { kind: 'number', key: 'ais.cogVectorsMinutes', label: 'COG plot length (minutes)', min: 1, max: 120 }
    ]
  },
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
          { kind: 'own', key: 'ais.filters.vesselTypes', load: () => import('./vessel-types-option/vessel-types-option.component').then(m => m.VESSEL_TYPES) }
        ]
      }
    ]
  }
];

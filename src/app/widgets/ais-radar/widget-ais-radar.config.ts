import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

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
